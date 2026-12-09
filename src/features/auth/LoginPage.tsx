import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QueuelessLogo } from '../../components/brand/QueuelessLogo';
import { ActionButton } from '../../components/ui/ActionButton';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { SERVICE_META } from '../../lib/constants';
import { sanitizeInternalRedirect } from '../../lib/redirect';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAuth } from './AuthContext';

export function LoginPage() {
  const { session, profile, loading, missingProfile, authError, signIn, signOut } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  const redirectParam = searchParams.get('redirect');

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!loading && session && profile) {
      navigate(sanitizeInternalRedirect(redirectParam, profile.role), { replace: true });
    }
  }, [loading, navigate, profile, redirectParam, session]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      setFormError('You appear to be offline. Reconnect to sign in.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await signIn(email, password);
      if (!result.ok) {
        setFormError(result.error ?? 'Could not sign in. Check your credentials.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface lg:grid lg:grid-cols-12">
      {/* Desktop Left Branding Panel */}
      <aside className="hidden lg:flex lg:col-span-5 bg-primary text-on-primary p-gutter-xl flex-col justify-between">
        <QueuelessLogo inverted size="md" />

        <div className="flex flex-col gap-gutter-lg max-w-md">
          <span className="inline-flex self-start items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-xs bg-accent text-on-accent font-label text-label-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
            Modern Campus Utility
          </span>
          <h1 className="font-headline text-display-lg text-on-primary text-balance">
            Your turn. Your time.
          </h1>
          <p className="font-body text-body-md text-accent text-pretty">
            Virtual queue management across campus counters. Students check in from anywhere;
            counter staff call and serve without physical crowding.
          </p>

          <div className="rounded-lg bg-primary-tint text-on-surface p-gutter-md border border-accent/30 grid grid-cols-2 gap-gutter-md">
            {(['canteen', 'library', 'academic-block', 'admin-block'] as const).map((slug) => {
              const meta = SERVICE_META[slug];
              return (
                <div key={slug} className="flex items-center gap-gutter-sm min-w-0">
                  <span className="w-8 h-8 rounded-sm bg-primary text-on-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      {meta.icon}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="font-headline text-label-lg text-on-surface truncate">
                      {slug === 'canteen' ? 'Food' : meta.name}
                    </p>
                    <p className="font-body text-label-sm text-on-surface-muted truncate">
                      {slug === 'canteen' ? '4 food outlets' : 'Virtual queue'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="font-body text-body-sm text-accent/80">
          Authenticated accounts automatically route to the Student or Staff portal.
        </p>
      </aside>

      {/* Main Auth Panel */}
      <main className="min-h-screen lg:min-h-0 lg:col-span-7 flex flex-col justify-between lg:justify-center items-center px-page-x py-gutter-xl max-w-[390px] lg:max-w-none mx-auto w-full">
        {/* Mobile Brand Header */}
        <header className="w-full flex items-center justify-between lg:hidden">
          <QueuelessLogo />
          <span className="px-gutter-sm py-gutter-xs rounded-xs bg-primary-tint text-on-primary-tint font-label text-label-sm">
            Campus Portal
          </span>
        </header>

        <div className="w-full max-w-[440px] flex-1 lg:flex-none flex flex-col justify-center gap-gutter-lg py-gutter-xl lg:py-0">
          <div className="flex flex-col gap-gutter-xs">
            <p className="font-label text-label-md text-primary lg:hidden">Your turn. Your time.</p>
            <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-on-surface">
              Sign in to Queueless
            </h1>
            <p className="font-body text-body-md text-on-surface-muted">
              Use your assigned account to join virtual queues or manage a service counter.
            </p>
          </div>

          {!isSupabaseConfigured ? (
            <ErrorAlert
              tone="warning"
              title="Supabase configuration required"
              message="Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local before signing in."
            />
          ) : null}

          {!isOnline ? (
            <ErrorAlert
              tone="warning"
              title="Offline"
              message="Network connection is unavailable. Reconnect to sign in."
            />
          ) : null}

          {missingProfile ? (
            <div className="rounded-lg bg-surface-card border border-border-subtle p-gutter-lg flex flex-col gap-gutter-md">
              <ErrorAlert
                title="Profile missing"
                message="You signed in, but this account has no row in public.profiles. Contact an administrator."
              />
              <ActionButton variant="danger" icon="logout" onClick={() => void signOut()}>
                Sign out
              </ActionButton>
            </div>
          ) : (
            <section className="rounded-lg bg-surface-card border border-border-subtle p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-md">
              {formError || authError ? (
                <ErrorAlert
                  title="Authentication failed"
                  message={formError ?? authError ?? 'Could not sign in.'}
                />
              ) : null}

              <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">Account email</span>
                  <div className="relative flex items-center">
                    <span
                      className="material-symbols-outlined text-[18px] text-on-surface-muted absolute left-gutter-md pointer-events-none"
                      aria-hidden="true"
                    >
                      mail
                    </span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@example.local"
                      autoComplete="email"
                      required
                      disabled={submitting || !isSupabaseConfigured}
                      className="min-h-[44px] w-full rounded bg-surface-card border border-border-subtle pl-10 pr-gutter-md font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-primary"
                    />
                  </div>
                </label>

                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="login-password" className="font-label text-label-md text-on-surface">
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <span
                      className="material-symbols-outlined text-[18px] text-on-surface-muted absolute left-gutter-md pointer-events-none"
                      aria-hidden="true"
                    >
                      lock
                    </span>
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      required
                      disabled={submitting || !isSupabaseConfigured}
                      className="min-h-[44px] w-full rounded bg-surface-card border border-border-subtle pl-10 pr-12 font-body text-body-md text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:ring-primary"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="w-[44px] h-[44px] absolute right-0 inline-flex items-center justify-center text-on-surface-muted hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                </div>

                <ActionButton
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  disabled={!isSupabaseConfigured || !isOnline}
                  className="w-full"
                >
                  {submitting ? 'Signing in…' : 'Sign in'}
                </ActionButton>
              </form>
            </section>
          )}
        </div>

        <footer className="lg:hidden text-center">
          <p className="font-body text-body-sm text-on-surface-muted">
            Portal access is assigned by your campus administrator.
          </p>
        </footer>
      </main>
    </div>
  );
}
