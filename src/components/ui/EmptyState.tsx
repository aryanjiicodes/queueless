import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: string;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-md bg-surface-card border border-border-subtle p-gutter-xl flex flex-col items-center justify-center text-center gap-gutter-sm">
      <span className="material-symbols-outlined text-[28px] text-on-surface-muted" aria-hidden="true">
        {icon}
      </span>
      <h2 className="font-headline text-title-md text-on-surface">{title}</h2>
      <p className="font-body text-body-sm text-on-surface-muted max-w-[320px]">{description}</p>
      {action ? <div className="mt-gutter-xs w-full max-w-[260px]">{action}</div> : null}
    </div>
  );
}
