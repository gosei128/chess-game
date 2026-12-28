import { useEffect, useRef, useState } from 'react';
import { ratingToTier } from '@arcade-chess/shared';
import { soundEngine } from '../../lib/sfx';
import type { createForge } from './royalForgeRuntime';
import './RoyalForge.css';

const storageKey = 'last-rank-promotion';

function lastPromotion() {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

// Keep this state in the arena so viewing the board and reopening results
// can't replay a promotion, even when session storage is unavailable.
export function usePromotionPlayback(id: string | undefined, reducedFx: boolean) {
  const [seen, setSeen] = useState(lastPromotion);
  const pending = id && seen !== id;
  const skip = reducedFx || (pending && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!pending) return;
    try {
      sessionStorage.setItem(storageKey, id);
    } catch {
      // In-memory state still covers this game.
    }
    if (skip) setSeen(id);
  }, [pending, id, skip]);

  return pending && !skip ? () => setSeen(id) : null;
}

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
            if (previous < 161 && current >= 161) soundEngine.playCoinReward(sound.current);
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
      className="royal-forge"
      aria-label={`Rank up! ${rank}, ${after} Elo`}
      onCancel={(event) => {
        event.preventDefault();
        onFinish();
      }}
      onClick={onFinish}
    >
      <button type="button" aria-label="Skip rank-up animation">
        <canvas ref={canvas} aria-hidden="true" />
        <span className="forge-headline" ref={headline}>
          <span>RANK UP!</span>
        </span>
        <span className="forge-caption" ref={caption}>
          <strong>{rank}</strong>
          <span className="forge-score">
            {before.toLocaleString()} → <b>{after.toLocaleString()} Elo</b>
            <span>+{after - before}</span>
          </span>
        </span>
      </button>
    </dialog>
  );
}
