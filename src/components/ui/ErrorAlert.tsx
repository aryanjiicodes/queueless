import { ActionButton } from './ActionButton';

interface ErrorAlertProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  tone?: 'error' | 'warning';
}

export function ErrorAlert({ title, message, onRetry, tone = 'error' }: ErrorAlertProps) {
  const boxClass =
    tone === 'warning'
      ? 'bg-warning-container text-on-warning-container border-warning/20'
      : 'bg-error-container text-on-error-container border-error/20';

  return (
    <div
      role={tone === 'warning' ? 'status' : 'alert'}
      className={`rounded-md border p-gutter-md flex items-start justify-between gap-gutter-sm ${boxClass}`}
    >
      <div className="flex items-start gap-gutter-sm">
        <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
          {tone === 'warning' ? 'warning' : 'error'}
        </span>
        <div className="flex flex-col gap-0.5">
          {title ? <p className="font-headline text-label-md">{title}</p> : null}
          <p className="font-body text-body-sm">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <ActionButton variant="outline" onClick={onRetry} className="shrink-0 !px-gutter-sm !text-label-md">
          Retry
        </ActionButton>
      ) : null}
    </div>
  );
}
