import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type ChunkyButtonVariant =
  | 'primary'
  | 'secondary'
  | 'mint'
  | 'tangerine'
  | 'danger'
  | 'ghost';

export type ChunkyButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface ChunkyButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChunkyButtonVariant;
  size?: ChunkyButtonSize;
  active?: boolean;
}

const VARIANT_CLASSES: Record<ChunkyButtonVariant, string> = {
  primary:
    'border-cobalt bg-cobalt text-white hover:bg-cobalt-hover active:shadow-none',
  secondary:
    'border-sand bg-surface text-ink hover:bg-surface-2 active:shadow-none',
  mint:
    'border-mint bg-mint text-white hover:brightness-105 active:shadow-none',
  tangerine:
    'border-tangerine bg-tangerine text-tangerine-ink hover:brightness-105 active:shadow-none',
  danger:
    'border-crimson bg-crimson text-white hover:brightness-105 active:shadow-none',
  ghost:
    'border-transparent bg-transparent text-muted shadow-none hover:bg-surface-2 hover:text-ink',
};

const LIP_SHADOW: Record<ChunkyButtonVariant, { sm: string; md: string }> = {
  primary: { sm: 'shadow-lip-cobalt-sm', md: 'shadow-lip-cobalt' },
  secondary: { sm: 'shadow-lip-sm', md: 'shadow-lip' },
  mint: { sm: 'shadow-lip-mint-sm', md: 'shadow-lip-mint' },
  tangerine: { sm: 'shadow-lip-tangerine', md: 'shadow-lip-tangerine' },
  danger: { sm: 'shadow-lip-crimson', md: 'shadow-lip-crimson' },
  ghost: { sm: 'shadow-none', md: 'shadow-none' },
};

const ACTIVE_SECONDARY_CLASSES =
  'border-cobalt bg-cobalt-tint text-cobalt hover:bg-cobalt-tint';

const SIZE_CLASSES: Record<ChunkyButtonSize, string> = {
  xs: 'min-h-8 gap-1.5 rounded-[10px] px-2.5 py-1 text-[11px] mb-[3px] active:translate-y-[3px] [&_svg]:size-3.5',
  sm: 'min-h-9 gap-1.5 rounded-xl px-3 py-1.5 text-xs mb-1 active:translate-y-1 [&_svg]:size-4',
  md: 'min-h-11 gap-2 rounded-[14px] px-4 py-2.5 text-[13px] mb-1 active:translate-y-1 [&_svg]:size-4',
  lg: 'min-h-[52px] gap-2.5 rounded-2xl px-5 py-3 text-[15px] mb-1 active:translate-y-1 [&_svg]:size-5',
};

export function ChunkyButton({
  variant = 'secondary',
  size = 'md',
  active = false,
  type = 'button',
  className,
  ...props
}: ChunkyButtonProps) {
  const effectiveVariant = active && variant === 'secondary' ? 'primary' : variant;
  const lipClass = size === 'xs' ? LIP_SHADOW[effectiveVariant].sm : LIP_SHADOW[effectiveVariant].md;

  return (
    <button
      type={type}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center border-2 font-sans font-extrabold uppercase tracking-[0.045em] transition-[transform,box-shadow,background-color,border-color] duration-75 ease-tactile select-none disabled:cursor-not-allowed disabled:opacity-55',
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        lipClass,
        variant === 'ghost' && 'mb-0 active:translate-y-0.5',
        active && variant === 'secondary' && ACTIVE_SECONDARY_CLASSES,
        className,
      )}
      {...props}
    />
  );
}
