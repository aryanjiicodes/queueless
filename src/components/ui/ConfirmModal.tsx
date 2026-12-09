import { ActionButton } from './ActionButton';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmVariant?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Keep',
  confirmVariant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-lg"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        className="w-full max-w-[400px] rounded-lg bg-surface-card border border-border-subtle p-gutter-xl flex flex-col gap-gutter-md"
      >
        <h2 id="confirm-modal-title" className="font-headline text-headline-md text-on-surface">
          {title}
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">{description}</p>
        <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
          <ActionButton variant="ghost" disabled={loading} onClick={onCancel} className="bg-surface-container text-on-surface">
            {cancelLabel}
          </ActionButton>
          <ActionButton variant={confirmVariant} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
