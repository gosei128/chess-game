import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

interface IvoryCardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: 'surface' | 'inset';
}

export function IvoryCard({ tone = 'surface', className, ...props }: IvoryCardProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-[20px] border-2 border-sand text-ink',
        tone === 'surface'
          ? 'bg-surface p-[clamp(16px,2vw,22px)] shadow-lip'
          : 'rounded-[14px] bg-surface-2 p-3 shadow-none',
        className,
      )}
      {...props}
    />
  );
}
