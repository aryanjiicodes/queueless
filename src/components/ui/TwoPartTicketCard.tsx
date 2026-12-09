import type { ReactNode } from 'react';

interface TwoPartTicketCardProps {
  layout?: 'vertical' | 'horizontal';
  tone?: 'default' | 'your-turn' | 'muted' | 'warning';
  stubContent: ReactNode;
  detailContent: ReactNode;
}

export function TwoPartTicketCard({
  layout = 'vertical',
  tone = 'default',
  stubContent,
  detailContent,
}: TwoPartTicketCardProps) {
  const outerBorder =
    tone === 'your-turn'
      ? 'bg-primary border-2 border-primary'
      : tone === 'warning'
        ? 'bg-surface-card border border-warning/40'
        : tone === 'muted'
          ? 'bg-surface-container border border-border-subtle'
          : 'bg-accent border border-primary/20';

  const stubBg =
    tone === 'muted'
      ? 'bg-surface-container text-on-surface'
      : tone === 'warning'
        ? 'bg-warning-container text-on-warning-container'
        : 'bg-primary text-on-primary';

  const seamBorder =
    tone === 'your-turn'
      ? 'border-accent/60'
      : tone === 'muted'
        ? 'border-border-subtle'
        : tone === 'warning'
          ? 'border-warning/30'
          : 'border-accent/40';

  const detailBg =
    tone === 'your-turn'
      ? 'bg-accent text-on-accent'
      : tone === 'muted' || tone === 'warning'
        ? 'bg-surface'
        : 'bg-primary-tint';

  if (layout === 'horizontal') {
    return (
      <article className={`w-full rounded-lg grid grid-cols-12 overflow-hidden ${outerBorder}`}>
        <div
          className={`col-span-12 md:col-span-5 p-gutter-md md:p-gutter-lg flex flex-col justify-between gap-gutter-sm border-b md:border-b-0 md:border-r border-dashed ${seamBorder} ${stubBg}`}
        >
          {stubContent}
        </div>
        <div
          className={`col-span-12 md:col-span-7 p-gutter-md md:p-gutter-lg flex flex-col justify-between gap-gutter-md ${detailBg}`}
        >
          {detailContent}
        </div>
      </article>
    );
  }

  return (
    <article className={`w-full rounded-lg flex flex-col overflow-hidden ${outerBorder}`}>
      <div className={`p-gutter-lg flex flex-col gap-gutter-md border-b border-dashed ${seamBorder} ${stubBg}`}>
        {stubContent}
      </div>
      <div className={`p-gutter-lg flex flex-col gap-gutter-md ${detailBg}`}>
        {detailContent}
      </div>
    </article>
  );
}
