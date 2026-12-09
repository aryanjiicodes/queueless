interface QueuelessLogoProps {
  inverted?: boolean;
  size?: 'sm' | 'md';
}

export function QueuelessLogo({ inverted = false, size = 'sm' }: QueuelessLogoProps) {
  const boxClass = size === 'md' ? 'w-9 h-9' : 'w-7 h-7';
  const svgSize = size === 'md' ? 20 : 16;
  const textClass =
    size === 'md'
      ? `font-headline text-headline-lg tracking-tight ${inverted ? 'text-on-primary' : 'text-primary'}`
      : `font-headline text-headline-md tracking-tight ${inverted ? 'text-on-primary' : 'text-primary'}`;

  return (
    <div className="flex items-center gap-gutter-sm">
      <span
        className={`${boxClass} rounded-sm flex items-center justify-center ${
          inverted ? 'bg-on-primary text-primary' : 'bg-primary text-on-primary'
        }`}
      >
        <svg width={svgSize} height={svgSize} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M5 7h10M7 12h10M9 17h10"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className={textClass}>queueless.</span>
    </div>
  );
}
