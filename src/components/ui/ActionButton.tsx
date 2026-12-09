import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'warning';

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  icon?: string;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:opacity-90',
  secondary: 'bg-primary-tint text-on-primary-tint border border-border-subtle hover:opacity-90',
  outline: 'bg-surface-card text-on-surface border border-border-subtle hover:bg-surface-container',
  danger: 'bg-error-container text-on-error-container border border-error/20 hover:opacity-90',
  warning: 'bg-warning-container text-on-warning-container border border-warning/20 hover:opacity-90',
  ghost: 'bg-transparent text-on-surface-muted hover:bg-surface-container hover:text-on-surface',
};

export function ActionButton({
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  className = '',
  children,
  type = 'button',
  ...rest
}: ActionButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`min-h-[44px] px-gutter-md rounded font-headline text-label-lg inline-flex items-center justify-center gap-gutter-xs transition-opacity duration-state-change ${
        isDisabled
          ? 'bg-surface-container text-on-surface-muted border border-border-subtle cursor-not-allowed opacity-80'
          : VARIANT_CLASSES[variant]
      } ${className}`}
      {...rest}
    >
      {loading ? (
        <span className="material-symbols-outlined text-[18px] animate-spin" aria-hidden="true">
          progress_activity
        </span>
      ) : icon ? (
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{children}</span>
    </button>
  );
}
