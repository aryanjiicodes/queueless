import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StaffShell } from '../../components/layout/StaffShell';
import { ActionButton } from '../../components/ui/ActionButton';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusPill } from '../../components/ui/StatusPill';
import { TwoPartTicketCard } from '../../components/ui/TwoPartTicketCard';
import { useAuth } from '../auth/AuthContext';
import { useStaffQueueData } from '../../hooks/useStaffQueueData';
import {
  addWalkInRpc,
  callNextTokenRpc,
  cancelTokenByStaffRpc,
  closeServiceRpc,
  completeAndCallNextRpc,
  completeTokenRpc,
  markMissedAndCallNextRpc,
  openServiceRpc,
  pauseServiceRpc,
  reenterMissedTokenRpc,
  staffMarkCheckedInRpc,
  updateServiceConfigRpc,
} from '../../lib/api';
import { CAMPUS_TIMEZONE } from '../../lib/constants';
import { mapRpcError } from '../../lib/errors';
import { formatElapsedSince } from '../../lib/eta';
import { formatInr } from '../../lib/foodMenus';
import type { FoodOrder, QueueToken } from '../../lib/types';

function formatOrderSummary(order: FoodOrder): string {
  return order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ');
}

function getCampusTodayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function QueueManagerPage() {
  const { serviceSlug } = useParams<{ serviceSlug?: string }>();
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();

  // Single coordinated hook with one unique Realtime channel lifecycle
  const {
    metricsList,
    activeMetric,
    queueTokens,
    ordersByTokenId,
    loading,
    refreshing,
    error,
    connection,
    refresh,
  } = useStaffQueueData(profile?.id, serviceSlug);

  const [mutating, setMutating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Walk-in modal state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInLabel, setWalkInLabel] = useState('');
  const [walkInReason, setWalkInReason] = useState('');
  const [walkInReceipt, setWalkInReceipt] = useState('');

  // Settings drawer state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [capInput, setCapInput] = useState('80');
  const [durMinInput, setDurMinInput] = useState('3');
  const [alertAheadInput, setAlertAheadInput] = useState('3');
  const [alertMinInput, setAlertMinInput] = useState('5');

  // Close queue modal state
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');

  // Cancel individual token confirmation
  const [cancelTarget, setCancelTarget] = useState<QueueToken | null>(null);

  const service = activeMetric?.service ?? null;
  const calledToken = queueTokens.find((t) => t.state === 'called') ?? null;
  const calledOrder = calledToken ? ordersByTokenId[calledToken.id] ?? null : null;
  const waitingTokens = queueTokens.filter((t) => t.state === 'waiting');
  const missedTokens = queueTokens.filter((t) => t.state === 'missed');
  const campusToday = activeMetric?.campus_today ?? getCampusTodayIso();
  const nowMs = Date.now();

  const isArrivalAware = service?.queue_mode === 'arrival_aware';
  const eligibleWaiting = isArrivalAware
    ? waitingTokens.filter(
        (t) =>
          Boolean(t.checked_in_at) &&
          Boolean(t.checkin_expires_at) &&
          new Date(t.checkin_expires_at!).getTime() > nowMs,
      )
    : waitingTokens;

  const canCallNext =
    Boolean(service) &&
    calledToken === null &&
    eligibleWaiting.length > 0 &&
    connection !== 'offline' &&
    !(service?.status === 'closed' && service?.drain_mode === false);

  async function runMutation<T>(fn: () => Promise<{ ok: boolean; code: never; message?: string; data?: T }>) {
    if (mutating) return;
    setMutating(true);
    setActionError(null);
    try {
      const res = await fn();
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      }
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed. Please try again.');
    } finally {
      setMutating(false);
    }
  }

  function openSettings() {
    if (!service) return;
    setCapInput(String(service.max_capacity));
    setDurMinInput(String(Math.max(1, Math.round(service.default_service_seconds / 60))));
    setAlertAheadInput(String(service.alert_ahead_threshold));
    setAlertMinInput(String(service.alert_minutes_threshold));
    setSettingsOpen(true);
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!service || mutating) return;
    const cap = Number.parseInt(capInput, 10);
    const durSec = Math.max(30, Number.parseInt(durMinInput, 10) * 60);
    const ahead = Number.parseInt(alertAheadInput, 10);
    const alertMin = Number.parseInt(alertMinInput, 10);

    setMutating(true);
    setActionError(null);
    try {
      const res = await updateServiceConfigRpc(service.id, cap, durSec, ahead, alertMin);
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      } else {
        setSettingsOpen(false);
      }
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setMutating(false);
    }
  }

  async function handleCreateWalkIn(e: FormEvent) {
    e.preventDefault();
    if (!service || mutating) return;
    setMutating(true);
    setActionError(null);
    try {
      const res = await addWalkInRpc(
        service.id,
        walkInLabel.trim() || null,
        walkInReason.trim() || null,
        service.slug === 'canteen' ? walkInReceipt.trim() || null : null,
      );
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      } else {
        setWalkInOpen(false);
        setWalkInLabel('');
        setWalkInReason('');
        setWalkInReceipt('');
      }
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create walk-in token.');
    } finally {
      setMutating(false);
    }
  }

  async function handleCloseQueue(mode: 'drain' | 'cancel_remaining') {
    if (!service || mutating) return;
    setMutating(true);
    setActionError(null);
    try {
      const res = await closeServiceRpc(service.id, mode, closeReason.trim() || null);
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      } else {
        setCloseOpen(false);
        setCloseReason('');
      }
      await refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to close queue.');
    } finally {
      setMutating(false);
    }
  }

  return (
    <StaffShell
      profile={profile}
      connection={connection}
      metricsList={metricsList}
      onSignOut={signOut}
    >
      {/* Top Controls Header */}
      <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-border-subtle">
        <div className="flex flex-wrap items-center gap-gutter-sm lg:gap-gutter-md">
          <label htmlFor="staff-service-select" className="sr-only">
            Select service
          </label>
          <select
            id="staff-service-select"
            value={service?.slug ?? serviceSlug ?? ''}
            onChange={(e) => navigate(`/staff/queue/${e.target.value}`)}
            className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-headline text-title-md text-on-surface focus:border-primary focus:ring-primary"
          >
            {metricsList.map((m) => (
              <option key={m.service.id} value={m.service.slug}>
                {m.service.name} — Counter 1
              </option>
            ))}
          </select>

          {service ? (
            <StatusPill
              variant={
                service.status === 'open'
                  ? 'open'
                  : service.status === 'paused'
                    ? 'paused'
                    : 'closed'
              }
              label={
                service.status === 'closed' && service.drain_mode
                  ? 'Closing (Drain)'
                  : undefined
              }
            />
          ) : null}

          <div className="hidden lg:block">
            <StatusPill
              variant={
                connection === 'live'
                  ? 'live'
                  : connection === 'offline'
                    ? 'offline'
                    : connection === 'polling'
                      ? 'polling'
                      : 'reconnecting'
              }
            />
          </div>
        </div>

        {service ? (
          <div className="flex flex-wrap items-center gap-gutter-xs sm:gap-gutter-sm">
            <ActionButton
              variant="secondary"
              icon="person_add"
              disabled={mutating || connection === 'offline' || service.status !== 'open'}
              onClick={() => setWalkInOpen(true)}
            >
              Add walk-in
            </ActionButton>
            {service.status === 'open' ? (
              <ActionButton
                variant="warning"
                icon="pause"
                disabled={mutating || connection === 'offline'}
                onClick={() =>
                  void runMutation(() => pauseServiceRpc(service.id) as never)
                }
              >
                Pause
              </ActionButton>
            ) : (
              <ActionButton
                variant="secondary"
                icon="play_arrow"
                disabled={mutating || connection === 'offline'}
                onClick={() =>
                  void runMutation(() => openServiceRpc(service.id) as never)
                }
              >
                Resume
              </ActionButton>
            )}
            <ActionButton
              variant="outline"
              icon="tune"
              disabled={mutating}
              onClick={openSettings}
            >
              Settings
            </ActionButton>
            {service.status !== 'closed' ? (
              <ActionButton
                variant="danger"
                icon="lock"
                disabled={mutating || connection === 'offline'}
                onClick={() => setCloseOpen(true)}
              >
                Close queue
              </ActionButton>
            ) : null}
            <ActionButton
              variant="outline"
              icon="refresh"
              loading={refreshing}
              onClick={() => void refresh()}
              aria-label="Refresh queue"
            >
              Refresh
            </ActionButton>
          </div>
        ) : null}
      </header>

      {connection === 'offline' ? (
        <ErrorAlert
          tone="warning"
          title="Offline"
          message="Queue actions are disabled until your network connection recovers."
          onRetry={() => void refresh()}
        />
      ) : null}

      {error ? <ErrorAlert message={error} onRetry={() => void refresh()} /> : null}
      {actionError ? <ErrorAlert message={actionError} /> : null}

      {loading ? (
        <SkeletonCard lines={4} />
      ) : !service ? (
        <EmptyState
          icon="assignment_late"
          title="No assigned queue found"
          description="Your staff account is not assigned to this service queue."
          action={
            <ActionButton variant="primary" onClick={() => navigate('/staff')} className="w-full">
              Back to Overview
            </ActionButton>
          }
        />
      ) : (
        <>
          {/* Counter Card: Currently Called OR Counter-Free State */}
          <section aria-label="Counter state">
            {calledToken ? (
              <TwoPartTicketCard
                layout="horizontal"
                tone="default"
                stubContent={
                  <>
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span className="font-label text-label-sm text-accent">
                        Currently called (1 active)
                      </span>
                      <StatusPill variant="called" compact />
                    </div>
                    <div>
                      <p className="font-mono text-display-lg text-on-primary tabular-nums">
                        {calledToken.token_code}
                      </p>
                      <p className="font-body text-body-sm text-accent tabular-nums mt-gutter-xs">
                        Waited {formatElapsedSince(calledToken.created_at)}
                        {calledToken.is_walk_in ? ` · ${calledToken.walk_in_label ?? 'Walk-in'}` : ''}
                        {calledToken.reason ? ` · ${calledToken.reason}` : ''}
                        {calledToken.order_receipt_ref ? ` · Receipt ${calledToken.order_receipt_ref}` : ''}
                        {calledToken.service_date < campusToday
                          ? ` · Prior day (${calledToken.service_date})`
                          : ''}
                      </p>
                    </div>
                  </>
                }
                detailContent={
                  <>
                    <div className="flex items-center justify-between gap-gutter-md">
                      <div>
                        <h2 className="font-headline text-headline-md text-on-surface">
                          Counter actions
                        </h2>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          Only one token can be actively called at Counter 1.
                        </p>
                      </div>
                      <span className="font-label text-label-sm text-on-primary-tint tabular-nums">
                        {eligibleWaiting.length} ready · {waitingTokens.length} waiting
                      </span>
                    </div>

                    {calledOrder ? (
                      <div className="p-gutter-md rounded-sm bg-surface-card border border-border-subtle flex flex-col gap-gutter-xs">
                        <div className="flex items-center justify-between gap-gutter-sm">
                          <span className="font-mono text-token-mono text-on-surface tabular-nums">
                            {calledOrder.order_ref}
                          </span>
                          <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
                            DEMO ORDER · Unpaid ({formatInr(calledOrder.total_amount_inr)})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-gutter-md gap-y-0.5">
                          {calledOrder.items.map((item, idx) => (
                            <span key={`${item.name}-${idx}`} className="font-body text-body-sm text-on-surface">
                              {item.quantity}× {item.name} ({formatInr(item.line_total_inr)})
                              {item.is_custom ? ' [Custom]' : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
                      <ActionButton
                        variant="primary"
                        icon="done_all"
                        loading={mutating}
                        disabled={connection === 'offline'}
                        onClick={() =>
                          void runMutation(() => completeAndCallNextRpc(calledToken.id) as never)
                        }
                      >
                        Complete &amp; next
                      </ActionButton>
                      <ActionButton
                        variant="secondary"
                        icon="check"
                        loading={mutating}
                        disabled={connection === 'offline'}
                        onClick={() =>
                          void runMutation(() => completeTokenRpc(calledToken.id) as never)
                        }
                      >
                        Complete
                      </ActionButton>
                      <ActionButton
                        variant="danger"
                        icon="person_off"
                        loading={mutating}
                        disabled={connection === 'offline'}
                        onClick={() =>
                          void runMutation(() => markMissedAndCallNextRpc(calledToken.id) as never)
                        }
                      >
                        No-show &amp; next
                      </ActionButton>
                      <ActionButton
                        variant="outline"
                        icon="campaign"
                        disabled
                        title="Complete or mark no-show before calling next"
                      >
                        Call next
                      </ActionButton>
                    </div>
                  </>
                }
              />
            ) : (
              <TwoPartTicketCard
                layout="horizontal"
                tone="muted"
                stubContent={
                  <>
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span className="font-label text-label-sm text-on-surface-muted">
                        Counter 1 status
                      </span>
                      <StatusPill variant="open" label="Counter free" compact />
                    </div>
                    <div>
                      <p className="font-headline text-headline-lg text-on-surface">
                        Ready for next
                      </p>
                      <p className="font-body text-body-sm text-on-surface-muted mt-gutter-xs">
                        No token is currently called at {service.name}.
                      </p>
                    </div>
                  </>
                }
                detailContent={
                  <>
                    <div className="flex items-center justify-between gap-gutter-md">
                      <div>
                        <h2 className="font-headline text-headline-md text-on-surface">
                          Call next student
                        </h2>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          {eligibleWaiting.length > 0
                            ? `Next eligible: ${eligibleWaiting[0].token_code}`
                            : waitingTokens.length > 0
                              ? 'Waiting students have not checked in yet.'
                              : 'Waiting queue is currently empty.'}
                        </p>
                      </div>
                      <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                        {waitingTokens.length} waiting
                      </span>
                    </div>

                    <ActionButton
                      variant="primary"
                      icon="campaign"
                      loading={mutating}
                      disabled={!canCallNext}
                      onClick={() =>
                        void runMutation(() => callNextTokenRpc(service.id) as never)
                      }
                      className="w-full sm:w-auto sm:self-start"
                    >
                      Call next
                    </ActionButton>
                  </>
                }
              />
            )}
          </section>

          {/* Waiting Queue — Exact Records */}
          <section aria-label="Waiting queue" className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-on-surface">Waiting queue</h2>
              <span className="px-gutter-sm py-gutter-xs rounded-xs bg-surface-container font-label text-label-sm text-on-surface-muted tabular-nums">
                {waitingTokens.length} {waitingTokens.length === 1 ? 'student' : 'students'}
              </span>
            </div>

            {waitingTokens.length === 0 ? (
              <EmptyState
                icon="inbox"
                title="Empty queue"
                description={`No students currently waiting in ${service.name}.`}
              />
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block rounded-md bg-surface-card border border-border-subtle overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface border-b border-border-subtle">
                      <tr>
                        <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-on-surface-muted">
                          Pos
                        </th>
                        <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-on-surface-muted">
                          Token
                        </th>
                        <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-on-surface-muted">
                          Waiting
                        </th>
                        <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-on-surface-muted">
                          Details
                        </th>
                        <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-on-surface-muted text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {waitingTokens.map((t, index) => {
                        const order = ordersByTokenId[t.id] ?? null;
                        const isFresh =
                          !isArrivalAware ||
                          (Boolean(t.checked_in_at) &&
                            Boolean(t.checkin_expires_at) &&
                            new Date(t.checkin_expires_at!).getTime() > nowMs);

                        return (
                          <tr key={t.id}>
                            <td className="px-gutter-lg py-gutter-md font-metric text-label-lg text-on-surface tabular-nums">
                              #{index + 1}
                            </td>
                            <td className="px-gutter-lg py-gutter-md">
                              <div className="flex items-center gap-gutter-xs flex-wrap">
                                <span className="font-mono text-token-mono text-primary tabular-nums">
                                  {t.token_code}
                                </span>
                                {t.is_walk_in ? (
                                  <span className="px-gutter-xs py-0.5 rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
                                    {t.walk_in_label ?? 'Walk-in'}
                                  </span>
                                ) : null}
                                {isArrivalAware ? (
                                  <StatusPill
                                    variant={isFresh ? 'checked-in' : 'checkin-required'}
                                    label={isFresh ? 'On site' : 'On the way'}
                                    compact
                                  />
                                ) : null}
                                {t.service_date < campusToday ? (
                                  <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
                                    {t.service_date}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-on-surface tabular-nums">
                              {formatElapsedSince(t.created_at)}
                            </td>
                            <td className="px-gutter-lg py-gutter-md font-body text-body-sm text-on-surface-muted">
                              {order ? (
                                <div className="flex flex-col gap-0.5">
                                  <div className="flex items-center gap-gutter-xs flex-wrap">
                                    <span className="font-headline text-body-sm text-on-surface">
                                      {formatOrderSummary(order)}
                                    </span>
                                    <span className="font-mono text-label-sm text-primary tabular-nums">
                                      {formatInr(order.total_amount_inr)}
                                    </span>
                                    <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
                                      Demo · Unpaid
                                    </span>
                                  </div>
                                  <span className="font-mono text-label-sm text-on-surface-muted">
                                    {order.order_ref}
                                  </span>
                                </div>
                              ) : (
                                <>
                                  {t.reason ?? 'General / No specific reason'}
                                  {t.order_receipt_ref ? ` · ${t.order_receipt_ref}` : ''}
                                </>
                              )}
                            </td>
                            <td className="px-gutter-lg py-gutter-md text-right">
                              <div className="inline-flex items-center gap-gutter-xs">
                                {isArrivalAware && !isFresh ? (
                                  <ActionButton
                                    variant="secondary"
                                    disabled={mutating || connection === 'offline'}
                                    onClick={() =>
                                      void runMutation(() => staffMarkCheckedInRpc(t.id) as never)
                                    }
                                    className="!px-gutter-sm !text-label-sm"
                                  >
                                    Mark arrived
                                  </ActionButton>
                                ) : null}
                                <ActionButton
                                  variant="danger"
                                  disabled={mutating || connection === 'offline'}
                                  onClick={() => setCancelTarget(t)}
                                  className="!px-gutter-sm !text-label-sm"
                                >
                                  Cancel
                                </ActionButton>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards (renders every waiting record) */}
                <div className="flex flex-col gap-gutter-sm md:hidden">
                  {waitingTokens.map((t, index) => {
                    const order = ordersByTokenId[t.id] ?? null;
                    const isFresh =
                      !isArrivalAware ||
                      (Boolean(t.checked_in_at) &&
                        Boolean(t.checkin_expires_at) &&
                        new Date(t.checkin_expires_at!).getTime() > nowMs);

                    return (
                      <article
                        key={t.id}
                        className="rounded-md bg-surface-card p-gutter-md border border-border-subtle flex flex-col gap-gutter-sm"
                      >
                        <div className="flex items-center justify-between gap-gutter-sm">
                          <div className="flex items-center gap-gutter-xs flex-wrap">
                            <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                              #{index + 1}
                            </span>
                            <span className="font-mono text-token-mono text-primary tabular-nums">
                              {t.token_code}
                            </span>
                            {t.is_walk_in ? (
                              <span className="px-gutter-xs py-0.5 rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
                                {t.walk_in_label ?? 'Walk-in'}
                              </span>
                            ) : null}
                            {isArrivalAware ? (
                              <StatusPill
                                variant={isFresh ? 'checked-in' : 'checkin-required'}
                                label={isFresh ? 'On site' : 'On the way'}
                                compact
                              />
                            ) : null}
                          </div>
                          <span className="font-label text-label-sm text-on-surface tabular-nums shrink-0">
                            {formatElapsedSince(t.created_at)}
                          </span>
                        </div>

                        {order ? (
                          <div className="rounded-sm bg-surface border border-border-subtle p-gutter-sm flex flex-col gap-0.5">
                            <div className="flex items-center justify-between gap-gutter-xs">
                              <span className="font-mono text-label-sm text-primary tabular-nums">
                                {formatInr(order.total_amount_inr)}
                              </span>
                              <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
                                Demo · Unpaid
                              </span>
                            </div>
                            <p className="font-body text-body-sm text-on-surface">
                              {formatOrderSummary(order)}
                            </p>
                          </div>
                        ) : (
                          <p className="font-body text-body-sm text-on-surface-muted">
                            {t.reason ?? 'General / No specific reason'}
                            {t.order_receipt_ref ? ` · Receipt ${t.order_receipt_ref}` : ''}
                          </p>
                        )}

                        <div className="flex items-center gap-gutter-xs">
                          {isArrivalAware && !isFresh ? (
                            <ActionButton
                              variant="secondary"
                              disabled={mutating || connection === 'offline'}
                              onClick={() =>
                                void runMutation(() => staffMarkCheckedInRpc(t.id) as never)
                              }
                              className="flex-1 !text-label-sm"
                            >
                              Mark arrived
                            </ActionButton>
                          ) : null}
                          <ActionButton
                            variant="danger"
                            disabled={mutating || connection === 'offline'}
                            onClick={() => setCancelTarget(t)}
                            className="!text-label-sm"
                          >
                            Cancel
                          </ActionButton>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* Missed Tokens Section */}
          {missedTokens.length > 0 ? (
            <section aria-label="Missed tokens" className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-on-surface">Missed tokens</h2>
                <span className="px-gutter-sm py-gutter-xs rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums">
                  {missedTokens.length}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                {missedTokens.map((t) => {
                  const canRecover =
                    t.reentry_count === 0 &&
                    Boolean(t.recovery_expires_at) &&
                    new Date(t.recovery_expires_at!).getTime() > nowMs &&
                    !(service.status === 'closed' && !service.drain_mode);

                  return (
                    <div
                      key={t.id}
                      className="rounded-md bg-surface-card p-gutter-md border border-border-subtle flex items-center justify-between gap-gutter-sm"
                    >
                      <div>
                        <p className="font-mono text-token-mono text-on-surface tabular-nums">
                          {t.token_code}
                        </p>
                        <p
                          className={`font-body text-body-sm ${
                            canRecover ? 'text-warning' : 'text-on-surface-muted'
                          }`}
                        >
                          {canRecover ? 'One-time recovery open' : 'Recovery expired'}
                        </p>
                      </div>
                      <ActionButton
                        variant="secondary"
                        disabled={!canRecover || mutating || connection === 'offline'}
                        onClick={() =>
                          void runMutation(() => reenterMissedTokenRpc(t.id) as never)
                        }
                        className="!text-label-sm"
                      >
                        {canRecover ? 'Recover token' : 'Expired'}
                      </ActionButton>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* Add Walk-in Modal */}
      <BottomSheet
        open={walkInOpen}
        onClose={() => {
          if (!mutating) setWalkInOpen(false);
        }}
        title="Add walk-in token"
        subtitle={service ? `${service.name} · Anonymous queue entry` : undefined}
        icon="person_add"
      >
        <form onSubmit={handleCreateWalkIn} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">
              Anonymous label (optional)
            </span>
            <input
              type="text"
              maxLength={40}
              value={walkInLabel}
              onChange={(e) => setWalkInLabel(e.target.value)}
              placeholder="Walk-in"
              className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface focus:border-primary focus:ring-primary"
            />
          </label>

          {service && service.reasons.length > 0 ? (
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">
                Service reason (optional)
              </span>
              <select
                value={walkInReason}
                onChange={(e) => setWalkInReason(e.target.value)}
                className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface focus:border-primary focus:ring-primary"
              >
                <option value="">General / No specific reason</option>
                {service.reasons.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {service?.slug === 'canteen' ? (
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">
                Order receipt ref (optional)
              </span>
              <input
                type="text"
                maxLength={32}
                value={walkInReceipt}
                onChange={(e) => setWalkInReceipt(e.target.value)}
                placeholder="e.g. ORD-105"
                className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-mono text-token-mono text-on-surface focus:border-primary focus:ring-primary"
              />
            </label>
          ) : null}

          <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
            <ActionButton
              variant="ghost"
              disabled={mutating}
              onClick={() => setWalkInOpen(false)}
              className="bg-surface-container text-on-surface"
            >
              Cancel
            </ActionButton>
            <ActionButton type="submit" variant="primary" loading={mutating}>
              Issue walk-in
            </ActionButton>
          </div>
        </form>
      </BottomSheet>

      {/* Service Settings Sheet */}
      <BottomSheet
        open={settingsOpen}
        onClose={() => {
          if (!mutating) setSettingsOpen(false);
        }}
        title={service ? `${service.name} settings` : 'Queue settings'}
        icon="tune"
      >
        <form onSubmit={handleSaveSettings} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">Queue capacity (1–500)</span>
            <input
              type="number"
              min={1}
              max={500}
              required
              value={capInput}
              onChange={(e) => setCapInput(e.target.value)}
              className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">
              Default service duration (minutes)
            </span>
            <input
              type="number"
              min={1}
              max={60}
              required
              value={durMinInput}
              onChange={(e) => setDurMinInput(e.target.value)}
              className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
            />
          </label>
          <div className="grid grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">Alert ahead</span>
              <input
                type="number"
                min={1}
                max={20}
                required
                value={alertAheadInput}
                onChange={(e) => setAlertAheadInput(e.target.value)}
                className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">Alert minutes</span>
              <input
                type="number"
                min={1}
                max={60}
                required
                value={alertMinInput}
                onChange={(e) => setAlertMinInput(e.target.value)}
                className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
            <ActionButton
              variant="ghost"
              disabled={mutating}
              onClick={() => setSettingsOpen(false)}
              className="bg-surface-container text-on-surface"
            >
              Cancel
            </ActionButton>
            <ActionButton type="submit" variant="primary" loading={mutating}>
              Save settings
            </ActionButton>
          </div>
        </form>
      </BottomSheet>

      {/* Close Queue Confirmation Modal */}
      <BottomSheet
        open={closeOpen}
        onClose={() => {
          if (!mutating) setCloseOpen(false);
        }}
        title={service ? `Close ${service.name} queue?` : 'Close queue?'}
        subtitle={`${waitingTokens.length} waiting`}
        icon="lock"
      >
        <div className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-sm text-on-surface-muted">
            Choose whether to finish serving outstanding waiting tokens or cancel them now.
          </p>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">
              Closure reason (optional)
            </span>
            <input
              type="text"
              maxLength={160}
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              placeholder="e.g. Counter closed for the day"
              className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
            />
          </label>
          <div className="flex flex-col gap-gutter-sm">
            <ActionButton
              variant="primary"
              loading={mutating}
              onClick={() => void handleCloseQueue('drain')}
              className="w-full"
            >
              Serve remaining queue (stop new joins)
            </ActionButton>
            <ActionButton
              variant="danger"
              loading={mutating}
              onClick={() => void handleCloseQueue('cancel_remaining')}
              className="w-full"
            >
              Cancel outstanding waiting tokens
            </ActionButton>
            <ActionButton
              variant="ghost"
              disabled={mutating}
              onClick={() => setCloseOpen(false)}
              className="w-full bg-surface-container text-on-surface"
            >
              Keep queue open
            </ActionButton>
          </div>
        </div>
      </BottomSheet>

      {/* Cancel Individual Token Confirmation */}
      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={`Cancel token ${cancelTarget?.token_code ?? ''}?`}
        description="This removes the waiting token from the queue immediately."
        confirmLabel="Cancel token"
        cancelLabel="Keep"
        loading={mutating}
        onConfirm={() => {
          if (!cancelTarget) return;
          const id = cancelTarget.id;
          setCancelTarget(null);
          void runMutation(() => cancelTokenByStaffRpc(id) as never);
        }}
        onCancel={() => setCancelTarget(null)}
      />
    </StaffShell>
  );
}
