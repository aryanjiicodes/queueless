import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchStaffMetrics, fetchStaffServiceQueue } from '../lib/api';
import { BOUNDED_POLL_INTERVAL_MS } from '../lib/constants';
import { mapRpcError } from '../lib/errors';
import { supabase } from '../lib/supabase';
import type { ConnectionHealth, FoodOrder, QueueToken, StaffServiceMetrics } from '../lib/types';

function makeChannelSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

export function useStaffQueueData(userId: string | undefined, selectedSlug?: string) {
  const [metricsList, setMetricsList] = useState<StaffServiceMetrics[]>([]);
  const [activeMetric, setActiveMetric] = useState<StaffServiceMetrics | null>(null);
  const [queueTokens, setQueueTokens] = useState<QueueToken[]>([]);
  const [ordersByTokenId, setOrdersByTokenId] = useState<Record<string, FoodOrder>>({});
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
        const list = Array.isArray(metricsRes.data) ? metricsRes.data : [];
        setMetricsList(list);

        const targetMetric =
          (selectedSlug ? list.find((m) => m.service.slug === selectedSlug) : undefined) ??
          list.find((m) => m.service.status === 'open') ??
          list[0] ??
          null;

        setActiveMetric(targetMetric);

        if (targetMetric) {
          const queueRes = await fetchStaffServiceQueue(targetMetric.service.id);
          if (!queueRes.ok) {
            setError(queueRes.message ?? 'Could not load queue tokens.');
            return;
          }
          setQueueTokens(queueRes.tokens);
          setOrdersByTokenId(queueRes.ordersByTokenId);
        } else {
          setQueueTokens([]);
          setOrdersByTokenId({});
        }
        setError(null);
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
    [selectedSlug, userId],
  );

  useEffect(() => {
    void syncStaff(false);
  }, [syncStaff]);

  useEffect(() => {
    if (!userId || !supabase) return;

    const channelName = `staff-portal-${userId}-${makeChannelSuffix()}`;
    const channel = supabase
      .channel(channelName)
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
  }, [syncStaff, userId]);

  return {
    metricsList,
    activeMetric,
    queueTokens,
    ordersByTokenId,
    loading,
    refreshing,
    error,
    connection,
    refresh: () => syncStaff(true),
  };
}
