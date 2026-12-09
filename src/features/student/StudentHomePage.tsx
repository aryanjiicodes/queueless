import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StudentShell } from '../../components/layout/StudentShell';
import { ActionButton } from '../../components/ui/ActionButton';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { ServiceCard } from '../../components/ui/ServiceCard';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import type { StatusVariant } from '../../components/ui/StatusPill';
import { TwoPartTicketCard } from '../../components/ui/TwoPartTicketCard';
import { useAuth } from '../auth/AuthContext';
import { useStudentPortalData } from '../../hooks/useStudentPortalData';
import { joinQueueRpc } from '../../lib/api';
import { SERVICE_META, SLICE_1_ENABLED_SLUGS } from '../../lib/constants';
import { mapRpcError } from '../../lib/errors';
import { formatEtaRange, formatServiceEtaPreview } from '../../lib/eta';
import type { StudentServiceOverview } from '../../lib/types';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function StudentHomePage() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { services, activeTokens, primaryToken, loading, refreshing, error, connection, refresh } =
    useStudentPortalData(profile?.id);

  const [selectedService, setSelectedService] = useState<StudentServiceOverview | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const activeBannerToken =
    activeTokens.length > 0 ? activeTokens[0] : primaryToken?.is_active ? primaryToken : null;

  function openJoinSheet(service: StudentServiceOverview) {
    setSelectedService(service);
    setSelectedReason('');
    setJoinError(null);
  }

  async function handleConfirmJoin() {
    if (!selectedService) return;
    setJoining(true);
    setJoinError(null);
    try {
      const res = await joinQueueRpc(
        selectedService.slug,
        selectedReason.trim() ? selectedReason.trim() : null,
      );
      if (!res.ok) {
        setJoinError(mapRpcError(res.code, res.message));
        await refresh();
        return;
      }
      setSelectedService(null);
      await refresh();
      navigate('/student/token');
    } finally {
      setJoining(false);
    }
  }

  return (
    <StudentShell
      profile={profile}
      connection={connection}
      onRefresh={() => void refresh()}
      refreshing={refreshing}
      onSignOut={signOut}
    >
      {/* Welcome Block */}
      <section aria-label="Welcome" className="flex flex-col gap-gutter-xs">
        <p className="font-label text-label-md text-primary">
          {getGreeting()}, {profile?.display_name ?? 'Student'}
        </p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface text-balance">
          Your campus. Less waiting.
        </h1>
        <p className="font-body text-body-sm text-on-surface-muted text-pretty">
          Join a queue and make the most of your time.
        </p>
      </section>

      {connection === 'offline' ? (
        <ErrorAlert
          tone="warning"
          title="Offline"
          message="Queue counts cannot update while offline. Reconnect to join a queue."
        />
      ) : null}

      {error ? <ErrorAlert message={error} onRetry={() => void refresh()} /> : null}

      {/* Active Token Banner */}
      {activeBannerToken ? (
        <section aria-label="Active queue token">
          <TwoPartTicketCard
            layout="horizontal"
            tone={activeBannerToken.token.state === 'called' ? 'your-turn' : 'default'}
            stubContent={
              <>
                <div className="flex items-center gap-gutter-xs text-accent">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {SERVICE_META[activeBannerToken.service.slug].icon}
                  </span>
                  <span className="font-label text-label-sm">
                    {activeBannerToken.token.state === 'called' ? 'Your turn' : 'Active'}
                  </span>
                </div>
                <div>
                  <p className="font-mono text-token-mono text-accent tabular-nums">
                    Token {activeBannerToken.token.token_code}
                  </p>
                  <p className="font-metric text-metric-md text-on-primary tabular-nums mt-gutter-xs">
                    {activeBannerToken.token.state === 'called'
                      ? 'Proceed now'
                      : formatEtaRange(
                          activeBannerToken.people_ahead,
                          activeBannerToken.effective_service_seconds,
                          activeBannerToken.has_active_call,
                        )}
                  </p>
                </div>
              </>
            }
            detailContent={
              <>
                <div>
                  <h2 className="font-headline text-title-md text-on-surface">
                    {activeBannerToken.service.name}
                  </h2>
                  <p className="font-body text-body-sm text-on-primary-tint tabular-nums">
                    {activeBannerToken.token.state === 'called'
                      ? 'Called to Counter 1'
                      : `${activeBannerToken.people_ahead} ${
                          activeBannerToken.people_ahead === 1 ? 'person' : 'people'
                        } ahead · Est. wait`}
                  </p>
                </div>
                <ActionButton
                  variant="primary"
                  onClick={() => navigate('/student/token')}
                  className="w-full"
                >
                  View token
                </ActionButton>
              </>
            }
          />
        </section>
      ) : null}

      {/* Campus Services 2x2 Utility Grid */}
      <section aria-label="Campus services" className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-on-surface">Campus services</h2>
          <span className="px-gutter-sm py-gutter-xs rounded-xs bg-surface-container font-label text-label-sm text-on-surface-muted tabular-nums">
            {services.length || 4} services
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-gutter-sm">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-gutter-sm items-stretch">
            {services.map((service) => {
              const meta = SERVICE_META[service.slug];
              const isSliceEnabled = SLICE_1_ENABLED_SLUGS.includes(service.slug);
              const existingToken = activeTokens.find((t) => t.service.id === service.id);
              const isFull = service.reserved_count >= service.max_capacity;

              let statusVariant: StatusVariant = 'unavailable';
              let statusLabel: string | undefined = 'Slice 2+';
              let subtitle = meta.subtitle;

              if (isSliceEnabled) {
                if (service.status === 'paused') {
                  statusVariant = 'paused';
                  statusLabel = 'Paused';
                  subtitle = service.status_reason ?? 'Temporarily paused';
                } else if (service.status === 'closed') {
                  statusVariant = 'closed';
                  statusLabel = 'Closed';
                  subtitle = service.status_reason ?? 'Queue closed';
                } else if (isFull) {
                  statusVariant = 'full';
                  statusLabel = 'Full';
                } else {
                  statusVariant = 'open';
                  statusLabel = 'Open';
                }
              } else {
                subtitle =
                  service.slug === 'canteen'
                    ? 'Available in Slice 3'
                    : 'Available in Slice 2';
              }

              if (existingToken) {
                subtitle = `In queue · ${existingToken.token.token_code}`;
              }

              const etaText = isSliceEnabled
                ? formatServiceEtaPreview(
                    service.waiting_count,
                    service.effective_service_seconds,
                    Boolean(service.current_called_code),
                    service.status,
                  )
                : 'Coming soon';

              const waitingText = isSliceEnabled
                ? `${service.waiting_count} waiting`
                : 'Not yet enabled';

              const canJoin =
                isSliceEnabled &&
                service.status === 'open' &&
                !isFull &&
                connection !== 'offline';

              return (
                <ServiceCard
                  key={service.id}
                  name={service.name}
                  subtitle={subtitle}
                  icon={meta.icon}
                  statusVariant={statusVariant}
                  statusLabel={statusLabel}
                  highlighted={Boolean(existingToken)}
                  muted={!isSliceEnabled || service.status !== 'open'}
                  metricPrimary={etaText}
                  metricSecondary={waitingText}
                  ctaLabel={
                    existingToken
                      ? 'View token'
                      : !isSliceEnabled
                        ? 'Unavailable'
                        : service.status === 'paused'
                          ? 'Queue paused'
                          : service.status === 'closed'
                            ? 'Queue closed'
                            : isFull
                              ? 'Queue full'
                              : 'Join queue'
                  }
                  ctaVariant={existingToken ? 'secondary' : 'primary'}
                  ctaDisabled={existingToken ? false : !canJoin}
                  onAction={() => {
                    if (existingToken) {
                      navigate('/student/token');
                    } else if (canJoin) {
                      openJoinSheet(service);
                    }
                  }}
                />
              );
            })}
          </div>
        )}
      </section>

      {/* Join Queue Bottom Sheet */}
      <BottomSheet
        open={Boolean(selectedService)}
        onClose={() => {
          if (!joining) setSelectedService(null);
        }}
        title={selectedService?.name ?? ''}
        subtitle={
          selectedService ? SERVICE_META[selectedService.slug].subtitle : undefined
        }
        icon={selectedService ? SERVICE_META[selectedService.slug].icon : undefined}
      >
        {selectedService ? (
          <div className="flex flex-col gap-gutter-lg">
            <div className="grid grid-cols-2 gap-gutter-md p-gutter-md rounded-md bg-surface border border-border-subtle">
              <div>
                <p className="font-label text-label-sm text-on-surface-muted">Estimated wait</p>
                <p className="font-metric text-metric-md text-on-surface tabular-nums">
                  {formatServiceEtaPreview(
                    selectedService.waiting_count,
                    selectedService.effective_service_seconds,
                    Boolean(selectedService.current_called_code),
                    selectedService.status,
                  )}
                </p>
              </div>
              <div>
                <p className="font-label text-label-sm text-on-surface-muted">Currently in line</p>
                <p className="font-metric text-metric-md text-on-surface tabular-nums">
                  {selectedService.waiting_count} waiting
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="join-reason" className="font-label text-label-md text-on-surface">
                Service reason (optional)
              </label>
              <select
                id="join-reason"
                value={selectedReason}
                onChange={(e) => setSelectedReason(e.target.value)}
                disabled={joining}
                className="min-h-[44px] w-full rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface focus:border-primary focus:ring-primary"
              >
                <option value="">General / No specific reason</option>
                {selectedService.reasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>

            {joinError ? <ErrorAlert message={joinError} /> : null}

            <div className="flex flex-col gap-gutter-sm">
              <ActionButton
                variant="primary"
                loading={joining}
                disabled={connection === 'offline'}
                onClick={() => void handleConfirmJoin()}
                className="w-full"
              >
                Confirm &amp; join queue
              </ActionButton>
              <ActionButton
                variant="ghost"
                disabled={joining}
                onClick={() => setSelectedService(null)}
                className="w-full"
              >
                Cancel
              </ActionButton>
            </div>
          </div>
        ) : null}
      </BottomSheet>
    </StudentShell>
  );
}
