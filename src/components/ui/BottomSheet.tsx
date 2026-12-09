import type { ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: string;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
}: BottomSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-30 bg-on-surface/40 flex items-end sm:items-center justify-center sm:p-gutter-lg"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bottom-sheet-title"
        className="w-full max-w-[390px] sm:max-w-[440px] rounded-t-xl sm:rounded-lg bg-surface-card border-t sm:border border-border-subtle p-gutter-xl flex flex-col gap-gutter-lg transition-transform duration-sheet-enter ease-sheet-enter"
      >
        <div className="w-10 h-1 rounded-full bg-border-subtle mx-auto sm:hidden" aria-hidden="true" />
        <header className="flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-md">
            {icon ? (
              <div className="w-10 h-10 rounded-md bg-primary-tint text-on-primary-tint flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {icon}
                </span>
              </div>
            ) : null}
            <div>
              <h2 id="bottom-sheet-title" className="font-headline text-headline-md text-on-surface">
                {title}
              </h2>
              {subtitle ? (
                <p className="font-body text-body-sm text-on-surface-muted">{subtitle}</p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="w-[44px] h-[44px] rounded text-on-surface-muted inline-flex items-center justify-center hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
