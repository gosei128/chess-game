import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type PillTone = 'neutral' | 'cobalt' | 'mint' | 'amber' | 'crimson';

interface PillBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: PillTone;
}

const TONE_CLASSES: Record<PillTone, string> = {
  neutral: 'border-sand bg-surface-2 text-muted',
  cobalt: 'border-cobalt bg-cobalt-tint text-cobalt',
  mint: 'border-mint bg-mint-tint text-mint-lip',
  amber: 'border-amber bg-amber-tint text-amber-ink',
  crimson: 'border-crimson bg-crimson-tint text-crimson-lip',
};

export function PillBadge({ tone = 'neutral', className, ...props }: PillBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-[9px] border-2 px-2.5 py-1 font-mono text-[10.5px] leading-none font-extrabold uppercase tracking-[0.04em] whitespace-nowrap [&_svg]:size-3.5',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
