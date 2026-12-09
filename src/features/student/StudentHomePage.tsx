import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StudentShell } from '../../components/layout/StudentShell';
import { ActionButton } from '../../components/ui/ActionButton';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { ServiceCard } from '../../components/ui/ServiceCard';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusPill, type StatusVariant } from '../../components/ui/StatusPill';
import { TwoPartTicketCard } from '../../components/ui/TwoPartTicketCard';
import { useAuth } from '../auth/AuthContext';
import { useStudentPortalData } from '../../hooks/useStudentPortalData';
import { joinQueueRpc } from '../../lib/api';
import {
  CAMPUS_STANDARD_SLUGS,
  FOOD_OUTLET_SLUGS,
  getServiceMeta,
} from '../../lib/constants';
import { mapRpcError } from '../../lib/errors';
import { formatEtaRange, formatServiceEtaPreview } from '../../lib/eta';
import { isFoodOutletSlug } from '../../lib/foodMenus';
import type { StudentServiceOverview } from '../../lib/types';
import { FoodOrderModal } from './FoodOrderModal';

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

  const [foodSheetOpen, setFoodSheetOpen] = useState(false);
  const [selectedFoodOutlet, setSelectedFoodOutlet] = useState<StudentServiceOverview | null>(null);
  const [selectedService, setSelectedService] = useState<StudentServiceOverview | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>('');
  const [orderReceiptRef, setOrderReceiptRef] = useState<string>('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const activeBannerToken =
    activeTokens.length > 0 ? activeTokens[0] : primaryToken?.is_active ? primaryToken : null;

  const foodOutlets = services.filter((s) => FOOD_OUTLET_SLUGS.includes(s.slug));
  const standardServices = services.filter((s) => CAMPUS_STANDARD_SLUGS.includes(s.slug));

  const activeFoodToken = activeTokens.find((t) => FOOD_OUTLET_SLUGS.includes(t.service.slug));
  const openFoodOutlets = foodOutlets.filter((s) => s.status === 'open');
  const totalFoodWaiting = foodOutlets.reduce((sum, s) => sum + s.waiting_count, 0);

  function openJoinSheet(service: StudentServiceOverview) {
    setFoodSheetOpen(false);
    if (isFoodOutletSlug(service.slug)) {
      setSelectedFoodOutlet(service);
      return;
    }
    setSelectedService(service);
    setSelectedReason('');
    setOrderReceiptRef('');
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
        selectedService.slug === 'canteen' && orderReceiptRef.trim()
          ? orderReceiptRef.trim()
          : null,
      );
      if (!res.ok) {
        setJoinError(mapRpcError(res.code, res.message));
        await refresh();
        return;
      }
      setSelectedService(null);
      await refresh();
      navigate(
        res.data?.token?.id
          ? `/student/token?tokenId=${res.data.token.id}`
          : '/student/token',
      );
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : 'Unable to join queue. Please try again.',
      );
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
                    {getServiceMeta(activeBannerToken.service.slug).icon}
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
                  onClick={() => navigate(`/student/token?tokenId=${activeBannerToken.token.id}`)}
                  className="w-full"
                >
                  View token
                </ActionButton>
              </>
            }
          />
        </section>
      ) : null}

      {/* Campus Services 2x2 Utility Grid: Food + Library + Academic Block + Admin Block */}
      <section aria-label="Campus services" className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-on-surface">Campus services</h2>
          <span className="px-gutter-sm py-gutter-xs rounded-xs bg-surface-container font-label text-label-sm text-on-surface-muted tabular-nums">
            4 categories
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
            {/* 1. Food Card (groups Canteen, Shakes Brother, Nescafé, Tapri) */}
            <ServiceCard
              name="Food"
              subtitle={
                activeFoodToken
                  ? `${activeFoodToken.service.name} · ${activeFoodToken.token.token_code}`
                  : openFoodOutlets.length > 0
                    ? `${openFoodOutlets.length} ${openFoodOutlets.length === 1 ? 'outlet' : 'outlets'} open`
                    : 'All outlets closed'
              }
              icon="restaurant"
              statusVariant={openFoodOutlets.length > 0 ? 'open' : 'closed'}
              statusLabel={openFoodOutlets.length > 0 ? 'Open' : 'Closed'}
              highlighted={Boolean(activeFoodToken)}
              muted={openFoodOutlets.length === 0}
              metricPrimary={
                openFoodOutlets.length > 0
                  ? `${foodOutlets.length} ${foodOutlets.length === 1 ? 'outlet' : 'outlets'}`
                  : 'Closed'
              }
              metricSecondary={`${totalFoodWaiting} total waiting`}
              ctaLabel={
                activeFoodToken && foodOutlets.length <= 1
                  ? 'View token'
                  : openFoodOutlets.length > 0
                    ? 'Select outlet'
                    : 'Closed'
              }
              ctaVariant={activeFoodToken ? 'secondary' : 'primary'}
              ctaDisabled={!activeFoodToken && openFoodOutlets.length === 0}
              onAction={() => {
                if (activeFoodToken && foodOutlets.length <= 1) {
                  navigate(`/student/token?tokenId=${activeFoodToken.token.id}`);
                } else {
                  setFoodSheetOpen(true);
                }
              }}
            />

            {/* 2–4. Standard Campus Services (Library, Academic Block, Admin Block) */}
            {standardServices.map((service) => {
              const meta = getServiceMeta(service.slug);
              const existingToken = activeTokens.find((t) => t.service.id === service.id);
              const isFull = service.reserved_count >= service.max_capacity;

              let statusVariant: StatusVariant = 'open';
              let statusLabel = 'Open';
              let subtitle = meta.subtitle;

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
              }

              if (existingToken) {
                subtitle = `In queue · ${existingToken.token.token_code}`;
              }

              const etaText = formatServiceEtaPreview(
                service.waiting_count,
                service.effective_service_seconds,
                Boolean(service.current_called_code),
                service.status,
              );

              const canJoin =
                service.status === 'open' && !isFull && connection !== 'offline';

              return (
                <ServiceCard
                  key={service.id}
                  name={service.name}
                  subtitle={subtitle}
                  icon={meta.icon}
                  statusVariant={statusVariant}
                  statusLabel={statusLabel}
                  highlighted={Boolean(existingToken)}
                  muted={service.status !== 'open'}
                  metricPrimary={etaText}
                  metricSecondary={`${service.waiting_count} waiting`}
                  ctaLabel={
                    existingToken
                      ? 'View token'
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
                      navigate(`/student/token?tokenId=${existingToken.token.id}`);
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

      {/* Food Outlet Selector Bottom Sheet */}
      <BottomSheet
        open={foodSheetOpen}
        onClose={() => setFoodSheetOpen(false)}
        title="Food outlets"
        subtitle="Each outlet runs an independent queue"
        icon="restaurant"
      >
        <div className="flex flex-col gap-gutter-sm">
          {foodOutlets.map((outlet) => {
            const meta = getServiceMeta(outlet.slug);
            const existing = activeTokens.find((t) => t.service.id === outlet.id);
            const isFull = outlet.reserved_count >= outlet.max_capacity;
            const canJoin =
              outlet.status === 'open' && !isFull && connection !== 'offline';

            return (
              <div
                key={outlet.id}
                className="rounded-md bg-surface border border-border-subtle p-gutter-md flex items-center justify-between gap-gutter-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-gutter-xs flex-wrap">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                      {meta.icon}
                    </span>
                    <p className="font-headline text-title-md text-on-surface">{outlet.name}</p>
                    <StatusPill
                      variant={
                        outlet.status === 'open'
                          ? 'open'
                          : outlet.status === 'paused'
                            ? 'paused'
                            : 'closed'
                      }
                      compact
                    />
                  </div>
                  <p className="font-body text-body-sm text-on-surface-muted tabular-nums mt-0.5">
                    {existing
                      ? `Active token: ${existing.token.token_code}`
                      : `${outlet.waiting_count} waiting · ${formatServiceEtaPreview(
                          outlet.waiting_count,
                          outlet.effective_service_seconds,
                          Boolean(outlet.current_called_code),
                          outlet.status,
                        )}`}
                  </p>
                </div>

                <ActionButton
                  variant={existing ? 'secondary' : 'primary'}
                  disabled={existing ? false : !canJoin}
                  onClick={() => {
                    if (existing) {
                      setFoodSheetOpen(false);
                      navigate(`/student/token?tokenId=${existing.token.id}`);
                    } else if (canJoin) {
                      openJoinSheet(outlet);
                    }
                  }}
                  className="shrink-0 !px-gutter-md !text-label-md"
                >
                  {existing ? 'View' : outlet.status === 'open' ? 'Join' : 'Closed'}
                </ActionButton>
              </div>
            );
          })}
        </div>
      </BottomSheet>

      {/* Join Queue Bottom Sheet */}
      <BottomSheet
        open={Boolean(selectedService)}
        onClose={() => {
          if (!joining) setSelectedService(null);
        }}
        title={selectedService?.name ?? ''}
        subtitle={
          selectedService ? getServiceMeta(selectedService.slug).subtitle : undefined
        }
        icon={selectedService ? getServiceMeta(selectedService.slug).icon : undefined}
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

            {selectedService.slug === 'canteen' ? (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">
                  Existing order receipt (optional, Canteen only)
                </span>
                <input
                  type="text"
                  maxLength={32}
                  value={orderReceiptRef}
                  onChange={(e) => setOrderReceiptRef(e.target.value)}
                  placeholder="e.g. ORD-128"
                  disabled={joining}
                  className="min-h-[44px] w-full rounded bg-surface-card border border-border-subtle px-gutter-md font-mono text-token-mono text-on-surface focus:border-primary focus:ring-primary"
                />
                <span className="font-body text-body-sm text-on-surface-muted">
                  Reference only; staff confirm actual handover at the counter.
                </span>
              </label>
            ) : null}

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
      {/* Food Ordering & Demo QR Checkout */}
      <FoodOrderModal
        key={selectedFoodOutlet?.id ?? 'none'}
        outlet={selectedFoodOutlet}
        offline={connection === 'offline'}
        onClose={() => setSelectedFoodOutlet(null)}
        onSuccess={async (tokenId) => {
          setSelectedFoodOutlet(null);
          await refresh();
          navigate(`/student/token?tokenId=${tokenId}`);
        }}
      />
    </StudentShell>
  );
}
