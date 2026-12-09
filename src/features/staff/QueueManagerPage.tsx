import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StaffShell } from '../../components/layout/StaffShell';
import { ActionButton } from '../../components/ui/ActionButton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusPill } from '../../components/ui/StatusPill';
import { TwoPartTicketCard } from '../../components/ui/TwoPartTicketCard';
import { useAuth } from '../auth/AuthContext';
import { useStaffQueueData } from '../../hooks/useStaffQueueData';
import {
  callNextTokenRpc,
  completeAndCallNextRpc,
  completeTokenRpc,
} from '../../lib/api';
import { CAMPUS_TIMEZONE, SLICE_1_ENABLED_SLUGS } from '../../lib/constants';
import { mapRpcError } from '../../lib/errors';
import { formatElapsedSince } from '../../lib/eta';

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

  // First load assigned services, resolving selected slug (defaulting to library in Slice 1)
  const targetSlug = serviceSlug ?? 'library';
  const { metricsList: initialMetrics } = useStaffQueueData(profile?.id);
  const matchedMetric =
    initialMetrics.find((m) => m.service.slug === targetSlug) ??
    initialMetrics.find((m) => SLICE_1_ENABLED_SLUGS.includes(m.service.slug));

  const {
    metricsList,
    queueTokens,
    loading,
    refreshing,
    error,
    connection,
    refresh,
  } = useStaffQueueData(profile?.id, matchedMetric?.service.id);

  const [mutating, setMutating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeMetric =
    metricsList.find((m) => m.service.id === matchedMetric?.service.id) ?? null;
  const service = activeMetric?.service ?? null;
  const isSliceEnabled = service ? SLICE_1_ENABLED_SLUGS.includes(service.slug) : false;

  const calledToken = queueTokens.find((t) => t.state === 'called') ?? null;
  const waitingTokens = queueTokens.filter((t) => t.state === 'waiting');
  const campusToday = activeMetric?.campus_today ?? getCampusTodayIso();

  const canCallNext =
    Boolean(service) &&
    isSliceEnabled &&
    calledToken === null &&
    waitingTokens.length > 0 &&
    connection !== 'offline' &&
    !(service?.status === 'closed' && service?.drain_mode === false);

  async function handleCallNext() {
    if (!service || mutating) return;
    setMutating(true);
    setActionError(null);
    try {
      const res = await callNextTokenRpc(service.id);
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      }
      await refresh();
    } finally {
      setMutating(false);
    }
  }

  async function handleComplete() {
    if (!calledToken || mutating) return;
    setMutating(true);
    setActionError(null);
    try {
      const res = await completeTokenRpc(calledToken.id);
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      }
      await refresh();
    } finally {
      setMutating(false);
    }
  }

  async function handleCompleteAndCallNext() {
    if (!calledToken || mutating) return;
    setMutating(true);
    setActionError(null);
    try {
      const res = await completeAndCallNextRpc(calledToken.id);
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      }
      await refresh();
    } finally {
      setMutating(false);
    }
  }

  return (
    <StaffShell profile={profile} connection={connection} onSignOut={signOut}>
      {/* Top Controls Header */}
      <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-border-subtle">
        <div className="flex flex-wrap items-center gap-gutter-sm lg:gap-gutter-md">
          <label htmlFor="staff-service-select" className="sr-only">
            Select service
          </label>
          <select
            id="staff-service-select"
            value={service?.slug ?? targetSlug}
            onChange={(e) => navigate(`/staff/queue/${e.target.value}`)}
            className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-headline text-title-md text-on-surface focus:border-primary focus:ring-primary"
          >
            {metricsList.map((m) => (
              <option
                key={m.service.id}
                value={m.service.slug}
                disabled={!SLICE_1_ENABLED_SLUGS.includes(m.service.slug)}
              >
                {m.service.name}
                {SLICE_1_ENABLED_SLUGS.includes(m.service.slug)
                  ? ' — Counter 1'
                  : ' (Upcoming slice)'}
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

        <ActionButton
          variant="outline"
          icon="refresh"
          loading={refreshing}
          onClick={() => void refresh()}
        >
          Refresh
        </ActionButton>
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
          title="Service not assigned"
          description="Your staff account is not assigned to the Library service queue."
          action={
            <ActionButton variant="primary" onClick={() => navigate('/staff')} className="w-full">
              Back to Overview
            </ActionButton>
          }
        />
      ) : !isSliceEnabled ? (
        <EmptyState
          icon="schedule"
          title={`${service.name} unlocks in a later slice`}
          description="Slice 1 implements the Library vertical slice first. Switch back to Library to operate the counter."
          action={
            <ActionButton
              variant="primary"
              onClick={() => navigate('/staff/queue/library')}
              className="w-full"
            >
              Open Library queue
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
                        {calledToken.reason ? ` · ${calledToken.reason}` : ''}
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
                        {waitingTokens.length} waiting
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                      <ActionButton
                        variant="primary"
                        icon="done_all"
                        loading={mutating}
                        disabled={connection === 'offline'}
                        onClick={() => void handleCompleteAndCallNext()}
                      >
                        Complete &amp; call next
                      </ActionButton>
                      <ActionButton
                        variant="secondary"
                        icon="check"
                        loading={mutating}
                        disabled={connection === 'offline'}
                        onClick={() => void handleComplete()}
                      >
                        Complete
                      </ActionButton>
                      <ActionButton
                        variant="outline"
                        icon="campaign"
                        disabled
                        title="Complete the current token before calling next"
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
                        No token is currently called at this counter.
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
                          {waitingTokens.length > 0
                            ? `Next up: ${waitingTokens[0].token_code}`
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
                      onClick={() => void handleCallNext()}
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
                description="No students currently waiting in the Library queue."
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
                          Service reason
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {waitingTokens.map((t, index) => (
                        <tr key={t.id}>
                          <td className="px-gutter-lg py-gutter-md font-metric text-label-lg text-on-surface tabular-nums">
                            #{index + 1}
                          </td>
                          <td className="px-gutter-lg py-gutter-md">
                            <div className="flex items-center gap-gutter-xs">
                              <span className="font-mono text-token-mono text-primary tabular-nums">
                                {t.token_code}
                              </span>
                              {t.is_walk_in ? (
                                <span className="px-gutter-xs py-0.5 rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
                                  {t.walk_in_label ?? 'Walk-in'}
                                </span>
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
                            {t.reason ?? 'General / No specific reason'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards (renders every waiting record) */}
                <div className="flex flex-col gap-gutter-sm md:hidden">
                  {waitingTokens.map((t, index) => (
                    <article
                      key={t.id}
                      className="rounded-md bg-surface-card p-gutter-md border border-border-subtle flex items-center justify-between gap-gutter-sm"
                    >
                      <div>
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
                          {t.service_date < campusToday ? (
                            <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
                              {t.service_date}
                            </span>
                          ) : null}
                        </div>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          {t.reason ?? 'General / No specific reason'}
                        </p>
                      </div>
                      <span className="font-label text-label-sm text-on-surface tabular-nums shrink-0">
                        {formatElapsedSince(t.created_at)}
                      </span>
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </StaffShell>
  );
}
