export type StatusVariant =
  | 'open'
  | 'paused'
  | 'closed'
  | 'full'
  | 'unavailable'
  | 'active'
  | 'waiting'
  | 'called'
  | 'approaching'
  | 'missed'
  | 'checked-in'
  | 'checkin-required'
  | 'checkin-expired'
  | 'completed'
  | 'cancelled'
  | 'live'
  | 'polling'
  | 'reconnecting'
  | 'offline';

interface StatusPillProps {
  variant: StatusVariant;
  label?: string;
  compact?: boolean;
}

const VARIANT_CONFIG: Record<
  StatusVariant,
  { defaultLabel: string; classes: string; dot?: boolean; icon?: string }
> = {
  open: {
    defaultLabel: 'Open',
    classes: 'bg-primary-tint text-on-primary-tint',
    dot: true,
  },
  paused: {
    defaultLabel: 'Paused',
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'pause_circle',
  },
  closed: {
    defaultLabel: 'Closed',
    classes: 'bg-error-container text-on-error-container',
    icon: 'lock',
  },
  full: {
    defaultLabel: 'Queue full',
    classes: 'bg-error-container text-on-error-container',
    icon: 'group_off',
  },
  unavailable: {
    defaultLabel: 'Unavailable',
    classes: 'bg-surface-container text-on-surface-muted',
    icon: 'schedule',
  },
  active: {
    defaultLabel: 'Active',
    classes: 'bg-primary text-on-primary',
    icon: 'confirmation_number',
  },
  waiting: {
    defaultLabel: 'Waiting',
    classes: 'bg-accent text-on-accent',
    dot: true,
  },
  called: {
    defaultLabel: 'Your turn',
    classes: 'bg-accent text-on-accent font-headline',
    icon: 'campaign',
  },
  approaching: {
    defaultLabel: 'Next soon',
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'notifications_active',
  },
  missed: {
    defaultLabel: 'Missed',
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'timer_off',
  },
  'checked-in': {
    defaultLabel: 'Checked in',
    classes: 'bg-accent text-on-accent',
    icon: 'check_circle',
  },
  'checkin-required': {
    defaultLabel: 'Check-in required',
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'qr_code_2',
  },
  'checkin-expired': {
    defaultLabel: 'Check-in expired',
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'history_toggle_off',
  },
  completed: {
    defaultLabel: 'Completed',
    classes: 'bg-surface-card border border-border-subtle text-on-surface-muted',
    icon: 'task_alt',
  },
  cancelled: {
    defaultLabel: 'Cancelled',
    classes: 'bg-surface-card text-error',
    icon: 'cancel',
  },
  live: {
    defaultLabel: 'Live updates',
    classes: 'bg-primary-tint text-on-primary-tint',
    dot: true,
  },
  polling: {
    defaultLabel: 'Syncing',
    classes: 'bg-primary-tint text-on-primary-tint',
    icon: 'sync',
  },
  reconnecting: {
    defaultLabel: 'Reconnecting',
    classes: 'bg-warning-container text-on-warning-container',
    icon: 'sync',
  },
  offline: {
    defaultLabel: 'Offline',
    classes: 'bg-error-container text-on-error-container',
    icon: 'cloud_off',
  },
};

export function StatusPill({ variant, label, compact = false }: StatusPillProps) {
  const cfg = VARIANT_CONFIG[variant];
  const pad = compact ? 'px-gutter-xs py-0.5' : 'px-gutter-sm py-gutter-xs';

  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1 ${pad} rounded-xs font-label text-label-sm whitespace-nowrap ${cfg.classes}`}
    >
      {cfg.dot && <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />}
      {cfg.icon && (
        <span className="material-symbols-outlined text-[13px] shrink-0" aria-hidden="true">
          {cfg.icon}
        </span>
      )}
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
