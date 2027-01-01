import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import type { rewards } from './rewardIconRuntime';

export interface IconProps {
  className?: string;
  value?: number;
  celebrate?: boolean;
}

// Both files use frames 0–59 for the burst and 60–180 for the idle loop.
// Small repeated price tags and standings use one still frame.
export function RewardIcon({ kind, value, className, celebrate, children }: IconProps & {
  kind: keyof typeof rewards;
  children: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const replay = useRef<(() => void) | undefined>(undefined);
  const last = useRef(value);
  const active = value !== undefined || !!celebrate;

  useEffect(() => {
    if (value !== undefined && last.current !== undefined && value > last.current) replay.current?.();
    last.current = value;
  }, [value]);

  useEffect(() => {
    const el = canvas.current!;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    let disposed = false;
    let visible = false;
    let raf = 0;
    let start = 0;
    let previous = -1;
    let player: Awaited<ReturnType<typeof rewards.streak.create>> | undefined;
    const reduced = () => media.matches || root.dataset.reducedFx === 'true';
    function draw(time: number) {
      if (!player || disposed || !visible) return;
      const still = reduced() || !active;
      const elapsed = Math.max(0, time - start) * 0.06;
      const frame = still ? 60 : Math.floor(elapsed < 60 ? elapsed : 60 + (elapsed - 60) % 120);
      if (frame !== previous) {
        el.getContext('2d')!.clearRect(0, 0, el.width, el.height);
        player.draw(frame / 60);
        el.dataset.ready = 'true';
        previous = frame;
      }
      if (!still) raf = requestAnimationFrame(draw);
    }
    function restart(burst = false) {
      cancelAnimationFrame(raf);
      const now = performance.now();
      start = now - (burst ? 0 : 1000);
      draw(now);
    }
    replay.current = () => restart(true);
    const refresh = () => restart();
    const preferences = new MutationObserver(refresh);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (!visible) return;
      if (player) restart(celebrate);
      else {
        observer.unobserve(el);
        void import('./rewardIconRuntime').then(async ({ rewards }) => {
          if (disposed) return;
          const instance = await rewards[kind].create(el);
          if (disposed) return instance.dispose();
          player = instance;
          observer.observe(el);
        }).catch(() => { /* Keep the static vector if Rive is unavailable. */ });
      }
    });
    observer.observe(el);
    if (active) {
      media.addEventListener('change', refresh);
      preferences.observe(root, { attributes: true, attributeFilter: ['data-reduced-fx'] });
    }
    return () => {
      disposed = true;
      replay.current = undefined;
      cancelAnimationFrame(raf);
      observer.disconnect();
      preferences.disconnect();
      media.removeEventListener('change', refresh);
      player?.dispose();
    };
  }, [kind, active, celebrate]);

  return (
    <span
      className={cn(
        'reward-icon relative inline-block size-[18px] flex-none align-middle [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:block [&>canvas]:!size-full [&>svg]:absolute [&>svg]:inset-0 [&>svg]:block [&>svg]:!size-full [&_canvas[data-ready]+svg]:hidden',
        className,
      )}
      aria-hidden="true"
    >
      <canvas ref={canvas} width="192" height="192" />
      {children}
    </span>
  );
}
