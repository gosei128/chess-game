import { useEffect, useRef } from 'react';
import { ratingToTier } from '@arcade-chess/shared';
import { soundEngine } from '../../lib/sfx';
import type { createForge } from './royalForgeRuntime';

export { usePromotionPlayback } from '../../hooks/usePromotionPlayback';

interface Props {
  before: number;
  after: number;
  soundEnabled: boolean;
  onFinish: () => void;
}

export function RoyalForge({ before, after, soundEnabled, onFinish }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const headline = useRef<HTMLSpanElement>(null);
  const caption = useRef<HTMLSpanElement>(null);
  const finish = useRef(onFinish);
  finish.current = onFinish;
  const sound = useRef(soundEnabled);
  sound.current = soundEnabled;

  useEffect(() => {
    const el = dialog.current!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let player: Awaited<ReturnType<typeof createForge>> | undefined;
    let stopped = false;
    let frame = 0;
    function done() {
      if (!stopped) finish.current();
      stopped = true;
    }
    reduced.addEventListener('change', done);
    // Asset failures or a suspended animation must never block the results.
    let timer = window.setTimeout(done, 2500);
    async function start() {
      const { createForge } = await import('./royalForgeRuntime');
      if (stopped) return;
      const instance = await createForge(canvas.current!, headline.current!, caption.current!, before, after);
      if (stopped) return instance.dispose();
      player = instance;
      window.clearTimeout(timer);
      el.showModal();
      timer = window.setTimeout(done, (instance.duration + 0.75) * 1000);
      const startTime = performance.now();
      let previous = -1;
      function tick(now: number) {
        if (stopped) return;
        const seconds = Math.max(0, (now - startTime) / 1000);
        const current = Math.round(Math.min(seconds, instance.duration) * 60);
        try {
          if (current !== previous) {
            instance.draw(current / 60);
            if (previous < 112 && current >= 112) soundEngine.playFinisherImpact(sound.current, 'strike');
            if (previous < 161 && current >= 161) soundEngine.playDiamondReward(sound.current);
            previous = current;
          }
          if (seconds < instance.duration) frame = requestAnimationFrame(tick);
        } catch {
          done();
        }
      }
      tick(startTime);
    }
    start().catch(done);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      reduced.removeEventListener('change', done);
      player?.dispose();
      el.close();
    };
  }, [before, after]);

  const rank = ratingToTier(after);
  return (
    <dialog
      ref={dialog}
      className="!w-[min(96vw,760px,138dvh)] !overflow-hidden !rounded-[22px] !border-2 !border-sand !p-0 !shadow-lip [container-type:inline-size] backdrop:bg-ink/[0.42]"
      aria-label={`Rank up! ${rank}, ${after} Elo`}
      onCancel={(event) => {
        event.preventDefault();
        onFinish();
      }}
      onClick={onFinish}
    >
      <button
        type="button"
        className="relative block h-[min(90dvh,clamp(306px,64cqw,480px))] w-full cursor-pointer rounded-[22px] border-0 bg-surface p-0 font-display !transform-none !shadow-none focus-visible:-outline-offset-4"
        aria-label="Skip rank-up animation"
      >
        <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden="true" />
        <span
          className="absolute inset-x-0 top-[5%] flex items-center justify-center gap-[0.48em] text-center text-[clamp(23px,5.25cqw,40px)] font-bold tracking-[0.045em] opacity-0 before:h-[0.38em] before:w-[1.5em] before:bg-amber before:content-[''] before:[clip-path:polygon(0_42%,73%_39%,73%_60%,0_58%,0_42%,78%_42%,89%_0,100%_50%,89%_100%,78%_58%)] after:h-[0.38em] after:w-[1.5em] after:-scale-x-100 after:bg-amber after:content-[''] after:[clip-path:polygon(0_42%,73%_39%,73%_60%,0_58%,0_42%,78%_42%,89%_0,100%_50%,89%_100%,78%_58%)]"
          ref={headline}
        >
          <span className="-rotate-3 text-cobalt-lip">RANK UP!</span>
        </span>
        <span className="absolute inset-x-0 top-[74.4%] text-center opacity-0" ref={caption}>
          <strong className="text-[clamp(24px,min(8cqw,9dvh),48px)] leading-[1.07] text-ink">
            {rank}
          </strong>
          <span className="mt-[0.8em] flex items-center justify-center gap-[0.55em] font-mono text-[clamp(13px,2.45cqw,18px)] leading-none font-bold text-muted normal-case tabular-nums">
            {before.toLocaleString()} → <b className="text-ink">{after.toLocaleString()} Elo</b>
            <span className="rounded-[7px] border border-mint bg-mint-tint px-[0.52em] py-[0.27em] text-[0.89em] text-mint-lip">
              +{after - before}
            </span>
          </span>
        </span>
      </button>
    </dialog>
  );
}
