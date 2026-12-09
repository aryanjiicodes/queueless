import { useNavigate } from 'react-router-dom';
import { StaffShell } from '../../components/layout/StaffShell';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { InsetMetricBox } from '../../components/ui/InsetMetricBox';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusPill } from '../../components/ui/StatusPill';
import { useAuth } from '../auth/AuthContext';
import { useStaffQueueData } from '../../hooks/useStaffQueueData';
import {
  CAMPUS_STANDARD_SLUGS,
  FOOD_OUTLET_SLUGS,
  getServiceMeta,
} from '../../lib/constants';
import { formatMinutesText } from '../../lib/eta';
import type { StaffServiceMetrics } from '../../lib/types';

function ServiceTile({
  item,
  onOpen,
}: {
  item: StaffServiceMetrics;
  onOpen: () => void;
}) {
  const s = item.service;
  const meta = getServiceMeta(s.slug);
  const statusVariant =
    s.status === 'open' ? 'open' : s.status === 'paused' ? 'paused' : 'closed';

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-md bg-surface-card border border-border-subtle hover:border-primary/50 p-gutter-md lg:p-gutter-lg text-left flex flex-col justify-between gap-gutter-md transition-colors duration-state-change focus:outline-none focus:ring-2 focus:ring-primary/40"
    >
      <div className="flex items-center justify-between gap-gutter-xs w-full">
        <span
          className={`w-10 h-10 rounded-sm flex items-center justify-center shrink-0 ${
            s.status === 'open'
              ? 'bg-primary-tint text-on-primary-tint'
              : 'bg-surface-container text-on-surface-muted'
          }`}
        >
          <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
            {meta.icon}
          </span>
        </span>
        <StatusPill variant={statusVariant} compact />
      </div>

      <div className="flex flex-col gap-gutter-xs">
        <h3 className="font-headline text-title-md text-on-surface">{s.name}</h3>
        <div className="flex items-baseline gap-gutter-xs">
          <span className="font-metric text-metric-lg text-on-surface tabular-nums">
            {item.waiting_count}
          </span>
          <span className="font-body text-body-sm text-on-surface-muted">waiting</span>
        </div>
      </div>
    </button>
  );
}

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

  const campusTiles = metricsList.filter((m) =>
    CAMPUS_STANDARD_SLUGS.includes(m.service.slug),
  );
  const foodTiles = metricsList.filter((m) =>
    FOOD_OUTLET_SLUGS.includes(m.service.slug),
  );

  return (
    <StaffShell
      profile={profile}
      connection={connection}
      metricsList={metricsList}
      onSignOut={signOut}
    >
      <header className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-border-subtle">
        <div>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-surface">
            Operations overview
          </h1>
          <p className="font-body text-body-sm text-on-surface-muted">
            Select any service tile to manage its live counter queue.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          {profile?.is_demo ? (
            <span className="px-gutter-sm py-gutter-xs rounded-xs bg-surface-container text-on-surface-muted font-label text-label-sm">
              Demo workspace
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

      {/* Compact Overall KPI Panels */}
      <section
        aria-label="Key operations metrics"
        className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md"
      >
        <InsetMetricBox label="Total waiting" value={loading ? '—' : totalWaiting} />
        <InsetMetricBox
          label="Completed today"
          value={loading ? '—' : completedToday}
          tone="primary"
        />
        <InsetMetricBox
          label="Median wait"
          value={loading ? '—' : formatMinutesText(overallWaitSeconds)}
        />
        <InsetMetricBox
          label="Missed turns"
          value={loading ? '—' : missedEventsToday}
          tone="warning"
        />
      </section>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : metricsList.length === 0 ? (
        <EmptyState
          icon="assignment_late"
          title="No assigned services"
          description="Ask an administrator to assign one or more campus services to your staff account."
        />
      ) : (
        <div className="flex flex-col gap-gutter-xl">
          {campusTiles.length > 0 ? (
            <section aria-label="Campus Services" className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Campus Services
                </h2>
                <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                  {campusTiles.length} counters
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
                {campusTiles.map((item) => (
                  <ServiceTile
                    key={item.service.id}
                    item={item}
                    onOpen={() => navigate(`/staff/queue/${item.service.slug}`)}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {foodTiles.length > 0 ? (
            <section aria-label="Food Outlets" className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-on-surface">Food Outlets</h2>
                <span className="font-label text-label-sm text-on-surface-muted tabular-nums">
                  {foodTiles.length} outlets
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
                {foodTiles.map((item) => (
                  <ServiceTile
                    key={item.service.id}
                    item={item}
                    onOpen={() => navigate(`/staff/queue/${item.service.slug}`)}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </StaffShell>
  );
}
