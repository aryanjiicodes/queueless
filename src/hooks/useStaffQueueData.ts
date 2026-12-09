import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchStaffMetrics, fetchStaffServiceQueue } from '../lib/api';
import { BOUNDED_POLL_INTERVAL_MS } from '../lib/constants';
import { mapRpcError } from '../lib/errors';
import { supabase } from '../lib/supabase';
import type { ConnectionHealth, QueueToken, StaffServiceMetrics } from '../lib/types';

export function useStaffQueueData(userId: string | undefined, selectedServiceId?: string) {
  const [metricsList, setMetricsList] = useState<StaffServiceMetrics[]>([]);
  const [queueTokens, setQueueTokens] = useState<QueueToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionHealth>(() =>
    navigator.onLine ? 'reconnecting' : 'offline',
  );
  const inFlightRef = useRef(false);

  const syncStaff = useCallback(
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
        const metricsRes = await fetchStaffMetrics();
        if (!metricsRes.ok) {
          setError(mapRpcError(metricsRes.code, metricsRes.message));
          return;
        }
        const list = metricsRes.data ?? [];
        setMetricsList(list);

        const targetId = selectedServiceId ?? list[0]?.service.id;
        if (targetId && list.some((m) => m.service.id === targetId)) {
          const queueRes = await fetchStaffServiceQueue(targetId);
          if (!queueRes.ok) {
            setError(queueRes.message ?? 'Could not load queue tokens.');
            return;
          }
          setQueueTokens(queueRes.tokens);
        } else {
          setQueueTokens([]);
        }
        setError(null);
      } catch {
        setError('Unable to reach server. Check your connection.');
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedServiceId, userId],
  );

  useEffect(() => {
    void syncStaff(false);
  }, [syncStaff]);

  useEffect(() => {
    if (!userId || !supabase) return;

    const channel = supabase
      .channel(`staff-portal-${userId}-${selectedServiceId ?? 'all'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'services' },
        () => {
          void syncStaff(false);
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'queue_tokens' },
        () => {
          void syncStaff(false);
        },
      )
      .subscribe((status) => {
        if (!navigator.onLine) {
          setConnection('offline');
        } else if (status === 'SUBSCRIBED') {
          setConnection('live');
          void syncStaff(false);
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
        void syncStaff(false);
      }
    };

    const handleOffline = () => setConnection('offline');

    window.addEventListener('online', handleVisibleOrOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleVisibleOrOnline);
    document.addEventListener('visibilitychange', handleVisibleOrOnline);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void syncStaff(false);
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
  }, [selectedServiceId, syncStaff, userId]);

  return {
    metricsList,
    queueTokens,
    loading,
    refreshing,
    error,
    connection,
    refresh: () => syncStaff(true),
  };
}
