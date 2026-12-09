import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StudentShell } from '../../components/layout/StudentShell';
import { ActionButton } from '../../components/ui/ActionButton';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { InsetMetricBox } from '../../components/ui/InsetMetricBox';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusPill } from '../../components/ui/StatusPill';
import { TwoPartTicketCard } from '../../components/ui/TwoPartTicketCard';
import { useAuth } from '../auth/AuthContext';
import { useStudentPortalData } from '../../hooks/useStudentPortalData';
import { cancelMyTokenRpc } from '../../lib/api';
import { getServiceMeta } from '../../lib/constants';
import { mapRpcError } from '../../lib/errors';
import { formatEtaBasisNote, formatEtaRange } from '../../lib/eta';
import { formatInr } from '../../lib/foodMenus';
import type { FoodOrder } from '../../lib/types';

function FoodOrderTicketPanel({ order }: { order: FoodOrder }) {
  return (
    <div className="p-gutter-md rounded-sm bg-surface-card border border-border-subtle flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-xs pb-gutter-xs border-b border-border-subtle">
        <span className="font-mono text-label-sm text-on-surface-muted tabular-nums">
          {order.order_ref}
        </span>
        <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
          Demo · Unpaid (No payment)
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        {order.items.map((item, idx) => (
          <div key={`${item.name}-${idx}`} className="flex items-center justify-between gap-gutter-sm">
            <span className="font-body text-body-sm text-on-surface">
              {item.quantity}× {item.name}
              {item.is_custom ? ' (Custom demo)' : ''}
            </span>
            <span className="font-mono text-body-sm text-on-surface tabular-nums">
              {formatInr(item.line_total_inr)}
            </span>
          </div>
        ))}
      </div>
      <div className="pt-gutter-xs border-t border-border-subtle flex items-center justify-between">
        <span className="font-headline text-label-md text-on-surface">Demo order total</span>
        <span className="font-metric text-title-md text-primary tabular-nums">
          {formatInr(order.total_amount_inr)}
        </span>
      </div>
    </div>
  );
}

export function MyTokenPage() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const { tokens, loading, refreshing, error, connection, refresh } = useStudentPortalData(
    profile?.id,
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (tokens.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !tokens.some((t) => t.token.id === selectedId)) {
      setSelectedId(tokens[0].token.id);
    }
  }, [selectedId, tokens]);

  const current = tokens.find((t) => t.token.id === selectedId) ?? tokens[0] ?? null;

  async function handleConfirmCancel() {
    if (!current) return;
    setCancelling(true);
    setActionError(null);
    try {
      const res = await cancelMyTokenRpc(current.token.id);
      if (!res.ok) {
        setActionError(mapRpcError(res.code, res.message));
      }
      setConfirmCancelOpen(false);
      await refresh();
    } finally {
      setCancelling(false);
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
      {connection === 'offline' ? (
        <ErrorAlert
          tone="warning"
          title="Offline — showing last synced status"
          message="Live queue updates are paused until your connection returns."
          onRetry={() => void refresh()}
        />
      ) : connection === 'reconnecting' ? (
        <ErrorAlert
          tone="warning"
          title="Reconnecting"
          message="Restoring live updates for your queue token…"
        />
      ) : null}

      {error ? <ErrorAlert message={error} onRetry={() => void refresh()} /> : null}
      {actionError ? <ErrorAlert message={actionError} /> : null}

      {loading ? (
        <SkeletonCard lines={4} />
      ) : !current ? (
        <EmptyState
          icon="confirmation_number"
          title="No active queue token"
          description="Join an open service queue from Home to receive a token and track your turn live."
          action={
            <ActionButton variant="primary" onClick={() => navigate('/student')} className="w-full">
              Browse services
            </ActionButton>
          }
        />
      ) : (
        <div className="flex flex-col gap-gutter-lg">
          {/* Real Multi-Service Switcher (shown only when >1 token exists) */}
          {tokens.length > 1 ? (
            <div
              role="tablist"
              aria-label="Your tokens"
              className="flex gap-gutter-xs p-gutter-xs rounded-md bg-surface-container border border-border-subtle overflow-x-auto"
            >
              {tokens.map((item) => {
                const selected = item.token.id === current.token.id;
                return (
                  <button
                    key={item.token.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedId(item.token.id)}
                    className={`min-h-[44px] px-gutter-md rounded-sm whitespace-nowrap text-label-sm ${
                      selected
                        ? 'bg-surface-card text-on-surface font-headline border border-border-subtle'
                        : 'text-on-surface-muted font-label'
                    }`}
                  >
                    {item.service.name} · {item.token.token_code}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Approaching-turn alert */}
          {current.token.state === 'waiting' &&
          current.people_ahead <= current.service.alert_ahead_threshold ? (
            <div
              role="status"
              className="rounded-md bg-warning-container text-on-warning-container border border-warning/20 p-gutter-md flex items-start gap-gutter-sm"
            >
              <span
                className="material-symbols-outlined text-[18px] shrink-0 mt-0.5"
                aria-hidden="true"
              >
                notifications_active
              </span>
              <div>
                <p className="font-headline text-label-md">Your turn is approaching</p>
                <p className="font-body text-body-sm">
                  {current.people_ahead === 0
                    ? `You are next in line at ${current.service.name}.`
                    : `${current.people_ahead} ${
                        current.people_ahead === 1 ? 'person' : 'people'
                      } ahead. Head near the ${current.service.name} desk soon.`}
                </p>
              </div>
            </div>
          ) : null}

          {/* State: CALLED (High-Visibility Collection Ticket) */}
          {current.token.state === 'called' ? (
            <TwoPartTicketCard
              tone="your-turn"
              stubContent={
                <>
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <StatusPill variant="called" />
                    <span className="font-label text-label-sm text-accent">
                      {current.service.name}
                    </span>
                  </div>
                  <div className="py-gutter-xs">
                    <p className="font-label text-label-md text-accent">Collection ticket</p>
                    <p className="font-mono text-display-lg text-on-primary tabular-nums tracking-tight">
                      {current.token.token_code}
                    </p>
                    {current.is_prior_day ? (
                      <p className="font-label text-label-sm text-accent mt-1">
                        Issued {current.token.service_date}
                      </p>
                    ) : null}
                  </div>
                </>
              }
              detailContent={
                <>
                  <div className="p-gutter-md rounded-md bg-primary-tint border border-primary/20 flex items-start gap-gutter-sm">
                    <span
                      className="material-symbols-outlined text-[20px] text-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      countertops
                    </span>
                    <p className="font-headline text-title-md text-on-surface">
                      Proceed to {current.service.name} Counter 1 and show this ticket to staff.
                    </p>
                  </div>
                  {current.food_order ? (
                    <FoodOrderTicketPanel order={current.food_order} />
                  ) : current.token.order_receipt_ref ? (
                    <div className="p-gutter-md rounded-md bg-surface-card border border-primary/20 flex items-center justify-between">
                      <div>
                        <p className="font-label text-label-sm text-on-surface-muted">
                          Existing order receipt
                        </p>
                        <p className="font-mono text-headline-lg text-on-surface tabular-nums">
                          {current.token.order_receipt_ref}
                        </p>
                      </div>
                      <span className="material-symbols-outlined text-[24px] text-primary" aria-hidden="true">
                        receipt_long
                      </span>
                    </div>
                  ) : null}
                  {current.token.reason && !current.food_order ? (
                    <p className="font-body text-body-sm text-on-accent">
                      Reason: {current.token.reason}
                    </p>
                  ) : null}
                </>
              }
            />
          ) : null}

          {/* State: WAITING */}
          {current.token.state === 'waiting' ? (
            <TwoPartTicketCard
              tone="default"
              stubContent={
                <>
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-xs text-accent">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {getServiceMeta(current.service.slug).icon}
                      </span>
                      <span className="font-headline text-title-md text-on-primary">
                        {current.service.name}
                      </span>
                    </div>
                    <StatusPill variant="waiting" />
                  </div>
                  <div>
                    <p className="font-label text-label-sm text-accent">Token number</p>
                    <p className="font-mono text-display-lg-mobile text-on-primary tabular-nums tracking-tight">
                      {current.token.token_code}
                    </p>
                    {current.is_prior_day ? (
                      <p className="font-label text-label-sm text-accent mt-1">
                        Carried from {current.token.service_date}
                      </p>
                    ) : null}
                  </div>
                </>
              }
              detailContent={
                <>
                  {current.service.status !== 'open' ? (
                    <ErrorAlert
                      tone="warning"
                      title={
                        current.service.status === 'paused' ? 'Queue paused' : 'Queue closing'
                      }
                      message={
                        current.service.status_reason ??
                        'Staff are continuing to serve existing waiting tokens.'
                      }
                    />
                  ) : null}

                  <div className="grid grid-cols-2 gap-gutter-sm">
                    <InsetMetricBox label="People ahead" value={current.people_ahead} />
                    <InsetMetricBox
                      label="Estimated wait"
                      value={
                        current.service.status === 'paused'
                          ? 'Unavailable'
                          : formatEtaRange(
                              current.people_ahead,
                              current.effective_service_seconds,
                              current.has_active_call,
                            )
                      }
                      tone={current.service.status === 'paused' ? 'muted' : 'default'}
                    />
                  </div>

                  <p className="font-body text-body-sm text-on-surface-muted">
                    {formatEtaBasisNote(current.sample_count)}. Keep this page open for live
                    in-app updates.
                  </p>

                  <div className="p-gutter-md rounded-sm bg-surface-card border border-border-subtle flex items-center justify-between">
                    <div>
                      <p className="font-label text-label-sm text-on-surface-muted">
                        Currently serving
                      </p>
                      <p className="font-mono text-metric-md text-primary tabular-nums">
                        {current.current_called_code ?? 'Counter ready'}
                      </p>
                    </div>
                    <span className="px-gutter-sm py-gutter-xs rounded-xs bg-primary-tint text-on-primary-tint font-label text-label-sm">
                      Counter 1
                    </span>
                  </div>

                  {current.food_order ? (
                    <FoodOrderTicketPanel order={current.food_order} />
                  ) : current.token.reason ? (
                    <div className="p-gutter-sm rounded-sm bg-surface-card border border-border-subtle">
                      <p className="font-label text-label-sm text-on-surface-muted">Reason</p>
                      <p className="font-body text-body-sm text-on-surface">
                        {current.token.reason}
                      </p>
                    </div>
                  ) : null}

                  <ActionButton
                    variant="danger"
                    icon="close"
                    disabled={connection === 'offline' || cancelling}
                    onClick={() => setConfirmCancelOpen(true)}
                    className="w-full"
                  >
                    Cancel token
                  </ActionButton>
                </>
              }
            />
          ) : null}

          {/* State: COMPLETED (Archived, visually distinct, never reusable) */}
          {current.token.state === 'completed' ? (
            <TwoPartTicketCard
              tone="muted"
              stubContent={
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div>
                    <p className="font-label text-label-sm text-on-surface-muted">
                      {current.service.name} · Archived
                    </p>
                    <p className="font-mono text-headline-lg text-on-surface-muted line-through tabular-nums">
                      {current.token.token_code}
                    </p>
                  </div>
                  <StatusPill variant="completed" />
                </div>
              }
              detailContent={
                <>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Service completed. This token is archived and cannot be reused.
                  </p>
                  <ActionButton variant="primary" onClick={() => navigate('/student')}>
                    Back to Home
                  </ActionButton>
                </>
              }
            />
          ) : null}

          {/* State: CANCELLED */}
          {current.token.state === 'cancelled' ? (
            <TwoPartTicketCard
              tone="warning"
              stubContent={
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div>
                    <p className="font-label text-label-sm">{current.service.name}</p>
                    <p className="font-mono text-headline-lg tabular-nums">
                      {current.token.token_code}
                    </p>
                  </div>
                  <StatusPill variant="cancelled" />
                </div>
              }
              detailContent={
                <>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    This token has been cancelled. You may rejoin any open queue from Home.
                  </p>
                  <ActionButton variant="primary" onClick={() => navigate('/student')}>
                    Browse services
                  </ActionButton>
                </>
              }
            />
          ) : null}

          {/* State: MISSED */}
          {current.token.state === 'missed' ? (
            <TwoPartTicketCard
              tone="warning"
              stubContent={
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div>
                    <p className="font-label text-label-sm">{current.service.name}</p>
                    <p className="font-mono text-headline-lg tabular-nums">
                      {current.token.token_code}
                    </p>
                  </div>
                  <StatusPill variant="missed" />
                </div>
              }
              detailContent={
                <>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {current.can_recover_missed
                      ? 'Your turn was marked missed. Ask counter staff within the recovery window for one-time re-entry.'
                      : 'Missed turn recovery is no longer available. You can join again from Home.'}
                  </p>
                  {!current.can_recover_missed ? (
                    <ActionButton variant="primary" onClick={() => navigate('/student')}>
                      Rejoin from Home
                    </ActionButton>
                  ) : null}
                </>
              }
            />
          ) : null}
        </div>
      )}

      <ConfirmModal
        open={confirmCancelOpen}
        title="Cancel your active token?"
        description={
          current
            ? `You will leave the ${current.service.name} queue (${current.token.token_code}).`
            : ''
        }
        confirmLabel="Cancel token"
        cancelLabel="Keep token"
        loading={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setConfirmCancelOpen(false)}
      />
    </StudentShell>
  );
}
