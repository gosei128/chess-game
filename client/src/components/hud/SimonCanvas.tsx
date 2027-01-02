import { useLayoutEffect, useRef } from 'react';

interface SimonCanvasProps<Scene extends string> {
  scene: Scene;
  draw: (ctx: CanvasRenderingContext2D, scene: Scene, seconds: number, still: boolean) => void;
  playKey?: number | string;
  reduced: boolean;
  width: number;
  height: number;
  label?: string;
  className?: string;
}

export function SimonCanvas<Scene extends string>({
  scene,
  draw,
  playKey,
  reduced,
  width,
  height,
  label,
  className,
}: SimonCanvasProps<Scene>) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let start = performance.now();
    let visible = true;

    const tick = (now: number) => {
      draw(ctx, scene, Math.max(0, now - start) / 1000, false);
      frame = requestAnimationFrame(tick);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      if (!reduced && !media.matches && visible && !document.hidden) frame = requestAnimationFrame(tick);
    };
    const refresh = () => {
      start = performance.now();
      // Draw synchronously even for loading screens shorter than one frame.
      draw(ctx, scene, 0, reduced || media.matches);
      schedule();
    };
    refresh();
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(el);
    document.addEventListener('visibilitychange', schedule);
    media.addEventListener('change', refresh);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      media.removeEventListener('change', refresh);
      cancelAnimationFrame(frame);
    };
  }, [draw, scene, reduced, playKey]);

  return (
    <canvas
      ref={canvas}
      width={width}
      height={height}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    />
  );
}
