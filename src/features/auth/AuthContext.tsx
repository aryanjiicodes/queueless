import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { Profile } from '../../lib/types';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  missingProfile: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authInitialized, setAuthInitialized] = useState<boolean>(!isSupabaseConfigured);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [missingProfile, setMissingProfile] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return;
    const seq = ++requestSeqRef.current;
    activeUserIdRef.current = userId;
    setProfileLoading(true);
    setAuthError(null);

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      // Discard stale responses if user signed out or switched accounts while in flight
      if (seq !== requestSeqRef.current || activeUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        setProfile(null);
        setMissingProfile(false);
        setAuthError(error.message || 'Could not load user profile.');
        return;
      }

      if (!data) {
        setProfile(null);
        setMissingProfile(true);
        return;
      }

      setMissingProfile(false);
      setProfile(data as Profile);
    } finally {
      if (seq === requestSeqRef.current && activeUserIdRef.current === userId) {
        setProfileLoading(false);
      }
    }
  }, []);

  // Auth listener strictly updates session state synchronously; profile fetching is deferred outside the callback.
  useEffect(() => {
    if (!supabase) {
      setAuthInitialized(true);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setAuthError(error.message);
      } else {
        setSession(data.session);
      }
      setAuthInitialized(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setAuthInitialized(true);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Deferred profile fetch keyed on session user ID with stale-response cancellation.
  useEffect(() => {
    if (!authInitialized) return;

    const userId = session?.user?.id ?? null;
    if (!userId) {
      requestSeqRef.current += 1;
      activeUserIdRef.current = null;
      setProfile(null);
      setMissingProfile(false);
      setAuthError(null);
      setProfileLoading(false);
      return;
    }

    const timerId = window.setTimeout(() => {
      void loadProfile(userId);
    }, 0);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [authInitialized, loadProfile, session?.user?.id]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!supabase) {
        return {
          ok: false,
          error:
            'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local.',
        };
      }

      const trimmedEmail = email.trim();
      if (!trimmedEmail || !password) {
        return { ok: false, error: 'Enter both your email and password.' };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        return { ok: false, error: error.message || 'Invalid email or password.' };
      }

      return { ok: true };
    },
    [],
  );

  const signOut = useCallback(async () => {
    requestSeqRef.current += 1;
    activeUserIdRef.current = null;
    setSession(null);
    setProfile(null);
    setMissingProfile(false);
    setAuthError(null);
    setProfileLoading(false);
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  const refreshProfile = useCallback(async () => {
    const userId = session?.user?.id;
    if (userId) {
      await loadProfile(userId);
    }
  }, [loadProfile, session?.user?.id]);

  const loading = !authInitialized || profileLoading;

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        loading,
        missingProfile,
        authError,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
