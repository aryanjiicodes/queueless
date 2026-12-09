import { useNavigate } from 'react-router-dom';
import { StaffShell } from '../../components/layout/StaffShell';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { InsetMetricBox } from '../../components/ui/InsetMetricBox';
import { ServiceCard } from '../../components/ui/ServiceCard';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import type { StatusVariant } from '../../components/ui/StatusPill';
import { StatusPill } from '../../components/ui/StatusPill';
import { useAuth } from '../auth/AuthContext';
import { useStaffQueueData } from '../../hooks/useStaffQueueData';
import { SERVICE_META, SLICE_1_ENABLED_SLUGS } from '../../lib/constants';
import { formatMinutesText, formatServiceEtaPreview } from '../../lib/eta';

export function StaffDashboardPage() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { metricsList, loading, error, connection, refresh } = useStaffQueueData(profile?.id);

  const totalWaiting = metricsList.reduce((acc, m) => acc + m.waiting_count, 0);
  const completedToday = metricsList.reduce((acc, m) => acc + m.completed_today, 0);
  const missedEventsToday = metricsList.reduce((acc, m) => acc + m.missed_events_today, 0);

  const waitSamples = metricsList
    .map((m) => m.median_student_wait_seconds)
    .filter((v): v is number => v !== null);
  const overallWaitSeconds =
    waitSamples.length > 0
      ? Math.round(waitSamples.reduce((a, b) => a + b, 0) / waitSamples.length)
      : null;

  return (
    <StaffShell profile={profile} connection={connection} onSignOut={signOut}>
      <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-border-subtle">
        <div>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-surface">
            Campus operations overview
          </h1>
          <p className="font-body text-body-sm text-on-surface-muted">
            Event-derived live queue status for your assigned campus counters.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          {profile?.is_demo ? (
            <span className="px-gutter-sm py-gutter-xs rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
              Demonstration data
            </span>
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
      </header>

      {connection === 'offline' ? (
        <ErrorAlert
          tone="warning"
          title="Offline"
          message="Live counter metrics paused until connection is restored."
          onRetry={() => void refresh()}
        />
      ) : null}

      {error ? <ErrorAlert message={error} onRetry={() => void refresh()} /> : null}

      {/* 4 Required KPI Panels */}
      <section aria-label="Key operations metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
        <InsetMetricBox
          label="Total students waiting"
          value={loading ? '—' : totalWaiting}
          sublabel="Assigned counters"
        />
        <InsetMetricBox
          label="Completed today"
          value={loading ? '—' : completedToday}
          tone="primary"
          sublabel="Actual completed events"
        />
        <InsetMetricBox
          label="Median student wait"
          value={loading ? '—' : formatMinutesText(overallWaitSeconds)}
          sublabel="Join to called"
        />
        <InsetMetricBox
          label="Missed turns today"
          value={loading ? '—' : missedEventsToday}
          tone="warning"
          sublabel="2-min recovery window"
        />
      </section>

      {/* Assigned Services */}
      <section aria-label="Service overview" className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-on-surface">
            Assigned service queues
          </h2>
          <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
            {metricsList.length} assigned
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : metricsList.length === 0 ? (
          <EmptyState
            icon="assignment_late"
            title="No assigned services"
            description="Ask an administrator to assign one or more campus services to your staff account."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch">
            {metricsList.map((item) => {
              const s = item.service;
              const meta = SERVICE_META[s.slug];
              const isSliceEnabled = SLICE_1_ENABLED_SLUGS.includes(s.slug);

              let statusVariant: StatusVariant = 'unavailable';
              let statusLabel: string | undefined = s.slug === 'canteen' ? 'Slice 3' : 'Slice 2';
              if (isSliceEnabled) {
                statusVariant =
                  s.status === 'open' ? 'open' : s.status === 'paused' ? 'paused' : 'closed';
                statusLabel = undefined;
              }

              const eta = formatServiceEtaPreview(
                item.waiting_count,
                item.effective_service_seconds,
                Boolean(item.current_called_code),
                s.status,
              );

              return (
                <ServiceCard
                  key={s.id}
                  name={s.name}
                  subtitle={
                    isSliceEnabled
                      ? `${item.waiting_count} waiting · Called: ${item.current_called_code ?? 'None'}`
                      : `Unlocks in ${s.slug === 'canteen' ? 'Slice 3' : 'Slice 2'}`
                  }
                  icon={meta.icon}
                  statusVariant={statusVariant}
                  statusLabel={statusLabel}
                  muted={!isSliceEnabled || s.status !== 'open'}
                  metricPrimary={eta}
                  metricSecondary={`Completed today: ${item.completed_today} · Currently missed: ${item.currently_missed_count}`}
                  ctaLabel={isSliceEnabled ? 'Manage queue' : 'Unavailable in Slice 1'}
                  ctaDisabled={!isSliceEnabled}
                  onAction={() => navigate(`/staff/queue/${s.slug}`)}
                />
              );
            })}
          </div>
        )}
      </section>
    </StaffShell>
  );
}
