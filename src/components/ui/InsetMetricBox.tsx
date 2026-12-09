interface InsetMetricBoxProps {
  label: string;
  value: string | number;
  sublabel?: string;
  mono?: boolean;
  tone?: 'default' | 'primary' | 'warning' | 'muted';
  tintBackground?: boolean;
}

const TONE_CLASS = {
  default: 'text-on-surface',
  primary: 'text-primary',
  warning: 'text-warning',
  muted: 'text-on-surface-muted',
};

export function InsetMetricBox({
  label,
  value,
  sublabel,
  mono = false,
  tone = 'default',
  tintBackground = false,
}: InsetMetricBoxProps) {
  return (
    <div
      className={`p-gutter-md rounded-sm border border-border-subtle ${
        tintBackground ? 'bg-primary-tint/50' : 'bg-surface-card'
      }`}
    >
      <p className="font-label text-label-sm text-on-surface-muted">{label}</p>
      <p
        className={`mt-gutter-xs tabular-nums ${
          mono ? 'font-mono text-metric-md' : 'font-metric text-metric-lg'
        } ${TONE_CLASS[tone]}`}
      >
        {value}
      </p>
      {sublabel ? <p className="font-body text-body-sm text-on-surface-muted mt-0.5">{sublabel}</p> : null}
    </div>
  );
}
