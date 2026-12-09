import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchMyTokenStatus,
  fetchStudentOverview,
} from '../lib/api';
import { BOUNDED_POLL_INTERVAL_MS } from '../lib/constants';
import { mapRpcError } from '../lib/errors';
import { supabase } from '../lib/supabase';
import type {
  ConnectionHealth,
  StudentServiceOverview,
  StudentTokenStatus,
} from '../lib/types';

function makeChannelSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export function useStudentPortalData(userId: string | undefined) {
  const [services, setServices] = useState<StudentServiceOverview[]>([]);
  const [tokens, setTokens] = useState<StudentTokenStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionHealth>(() =>
    navigator.onLine ? 'reconnecting' : 'offline',
  );
  const inFlightRef = useRef(false);

  const syncAll = useCallback(
    async (isManual = false) => {
      if (!userId || !supabase) {
        setLoading(false);
        return;
      }
      if (!navigator.onLine) {
        setConnection('offline');
        setLoading(false);
        return;
      }
      if (inFlightRef.current && !isManual) return;
      inFlightRef.current = true;
      if (isManual) setRefreshing(true);

      try {
        const [overviewRes, tokensRes] = await Promise.all([
          fetchStudentOverview(),
          fetchMyTokenStatus(),
        ]);

        if (!overviewRes.ok) {
          setError(mapRpcError(overviewRes.code, overviewRes.message));
        } else if (!tokensRes.ok) {
          setError(mapRpcError(tokensRes.code, tokensRes.message));
        } else {
          setServices(Array.isArray(overviewRes.data) ? overviewRes.data : []);
          setTokens(Array.isArray(tokensRes.data) ? tokensRes.data : []);
          setError(null);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to reach server. Check your connection.',
        );
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    void syncAll(false);
  }, [syncAll]);

  useEffect(() => {
    if (!userId || !supabase) return;

    const channelName = `student-portal-${userId}-${makeChannelSuffix()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'services' },
        () => {
          void syncAll(false);
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_tokens',
          filter: `student_id=eq.${userId}`,
        },
        () => {
          void syncAll(false);
        },
      )
      .subscribe((status) => {
        if (!navigator.onLine) {
          setConnection('offline');
        } else if (status === 'SUBSCRIBED') {
          setConnection('live');
          void syncAll(false);
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setConnection('polling');
        } else {
          setConnection('reconnecting');
        }
      });

    const handleVisibleOrOnline = () => {
      if (!navigator.onLine) {
        setConnection('offline');
        return;
      }
      if (document.visibilityState === 'visible') {
        void syncAll(false);
      }
    };

    const handleOffline = () => setConnection('offline');

    window.addEventListener('online', handleVisibleOrOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleVisibleOrOnline);
    document.addEventListener('visibilitychange', handleVisibleOrOnline);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncAll(false);
      }
    }, BOUNDED_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('online', handleVisibleOrOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleVisibleOrOnline);
      document.removeEventListener('visibilitychange', handleVisibleOrOnline);
      void supabase?.removeChannel(channel);
    };
  }, [syncAll, userId]);

  const activeTokens = tokens.filter((t) => t.is_active);
  const primaryToken = activeTokens[0] ?? tokens[0] ?? null;

  return {
    services,
    tokens,
    activeTokens,
    primaryToken,
    loading,
    refreshing,
    error,
    connection,
    refresh: () => syncAll(true),
  };
}
