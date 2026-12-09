import type { ReactNode } from 'react';
import { ActionButton } from './ActionButton';
import { StatusPill, type StatusVariant } from './StatusPill';

interface ServiceCardProps {
  name: string;
  subtitle: string;
  icon: string;
  statusVariant: StatusVariant;
  statusLabel?: string;
  highlighted?: boolean;
  muted?: boolean;
  metricPrimary: string;
  metricSecondary: string;
  ctaLabel: string;
  ctaVariant?: 'primary' | 'secondary';
  ctaDisabled?: boolean;
  onAction: () => void;
  extraContent?: ReactNode;
}

export function ServiceCard({
  name,
  subtitle,
  icon,
  statusVariant,
  statusLabel,
  highlighted = false,
  muted = false,
  metricPrimary,
  metricSecondary,
  ctaLabel,
  ctaVariant = 'primary',
  ctaDisabled = false,
  onAction,
  extraContent,
}: ServiceCardProps) {
  return (
    <article
      className={`h-full rounded-md bg-surface-card p-gutter-md border flex flex-col justify-between gap-gutter-md ${
        highlighted ? 'border-primary/40' : 'border-border-subtle'
      }`}
    >
      <div className="flex flex-col gap-gutter-sm">
        <div className="flex items-center justify-between gap-gutter-xs">
          <span
            className={`w-8 h-8 rounded-sm flex items-center justify-center ${
              muted
                ? 'bg-surface-container text-on-surface-muted'
                : 'bg-primary-tint text-on-primary-tint'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {icon}
            </span>
          </span>
          <StatusPill variant={statusVariant} label={statusLabel} compact />
        </div>

        <div>
          <h3 className="font-headline text-title-md text-on-surface">{name}</h3>
          <p
            className={`font-label text-label-sm ${
              highlighted ? 'text-primary' : 'text-on-surface-muted'
            }`}
          >
            {subtitle}
          </p>
        </div>

        <div
          className={`p-gutter-sm rounded-sm border border-border-subtle ${
            highlighted ? 'bg-primary-tint/50' : 'bg-surface'
          }`}
        >
          <p
            className={`font-metric text-metric-md tabular-nums ${
              muted ? 'text-on-surface-muted' : 'text-on-surface'
            }`}
          >
            {metricPrimary}
          </p>
          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
            {metricSecondary}
          </p>
        </div>

        {extraContent}
      </div>

      <ActionButton
        variant={ctaVariant}
        disabled={ctaDisabled}
        onClick={onAction}
        className="w-full"
      >
        {ctaLabel}
      </ActionButton>
    </article>
  );
}
