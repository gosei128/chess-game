import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Square } from '@arcade-chess/shared';
import { soundEngine } from '../../lib/sfx';
import type { kingStomp } from './kingStompRuntime';

interface Props {
  arenaRef: RefObject<HTMLElement | null>;
  side: 'player' | 'rival';
  slot: 1 | 2;
  kingSquare: Square | null;
  reducedFx: boolean;
  soundEnabled: boolean;
  onLand: () => void;
  onFinish: () => void;
}

const mix = (from: number, to: number, t: number) => from + (to - from) * t;

export function KingStomp(props: Props) {
  const { arenaRef, side, slot, kingSquare, reducedFx } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const current = useRef(props);
  current.current = props;

  useEffect(() => {
    const arena = arenaRef.current;
    const canvas = canvasRef.current;
    const board = arena?.querySelector<HTMLElement>('.board-grid');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!arena || !canvas || !board || reducedFx || reduced.matches) {
      current.current.onFinish();
      return;
    }

    const king = board.querySelector<HTMLElement>(`[data-square="${kingSquare}"] .board-piece-img`);
    const points = arena.querySelector<HTMLElement>(`[data-wins="${side}"]`);
    // The arena renders both compact and desktop player cards. Only one is visible.
    const slots = Array.from(arena.querySelectorAll<HTMLElement>(`[data-king-slot="${side}-${slot}"]`));
    let player: Awaited<ReturnType<typeof kingStomp.create>> | undefined;
    let frame = 0;
    let finished = false;
    let start = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      current.current.onFinish();
    };
    const skip = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      finish();
    };
    window.addEventListener('keydown', skip, true);
    reduced.addEventListener('change', finish);
    // Never block results on a failed download, suspended tab or renderer.
    let timer = window.setTimeout(finish, 3000);

    function land(target: HTMLElement) {
      current.current.onLand();
      target.animate([
        { transform: 'scale(1.36, .72)' },
        { transform: 'scale(.96, 1.2)', offset: .42 },
        { transform: 'scale(1)' },
      ], { duration: 255, easing: 'ease-out' });
      points?.animate([{ transform: 'scale(1.32)', color: '#ffda6b' }, { transform: 'scale(1)' }],
        { duration: 270, easing: 'ease-out' });
      soundEngine.playFinisherImpact(current.current.soundEnabled, 'stomp');
      window.clearTimeout(timer);
      timer = window.setTimeout(finish, 310);
    }

    const run = async () => {
      const { kingStomp } = await import('./kingStompRuntime');
      if (finished) return;
      const instance = await kingStomp.create(canvas);
      if (finished) return instance.dispose();
      player = instance;
      const flight = instance.artboard.node('Flight');
      const strike = instance.artboard.node('Strike');

      // Rive animates the king and normalized travel. Resolve the endpoints in
      // viewport coordinates so flips, perspective, resizing and scroll all work.
      const tick = (now: number) => {
        if (finished) return;
        try {
          if (!start) start = now;
          const time = (now - start) / 1000;
          const target = slots.find((s) => s.getClientRects().length);
          if (!target) return finish();
          const bounds = board.getBoundingClientRect();
          const origin = king?.getBoundingClientRect() ?? bounds;
          const dest = target.getBoundingClientRect();
          if (!bounds.width) return finish();
          if (time >= instance.duration) {
            canvas.hidden = true;
            canvas.parentElement?.style.removeProperty('--stomp-dim');
            king?.style.removeProperty('visibility');
            land(target);
            return;
          }
          instance.draw(time);
          const lift = flight.x;
          const aim = flight.y;
          const drop = strike.x;
          const cx = mix(origin.x + origin.width / 2, bounds.x + bounds.width / 2, lift);
          const cy = mix(origin.y + origin.height / 2, bounds.y + bounds.height / 2, lift);
          const tx = dest.x + dest.width / 2;
          const ty = dest.y + dest.height / 2;
          const above = Math.max(ty - bounds.width * .41, bounds.width * .14);
          const x = mix(cx, tx, aim);
          const y = mix(mix(cy, above, aim), ty, drop);
          // The 352px king sits in a 448px artboard and lands at 67% scale.
          const size = mix(bounds.width * .38, dest.width * 1.28 / .67, drop);
          canvas.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${size / 352})`;
          canvas.parentElement?.style.setProperty('--stomp-dim', String(strike.y));
          if (king) king.style.visibility = 'hidden';
          frame = requestAnimationFrame(tick);
        } catch (error) {
          console.warn('Rive king frame failed', error);
          finish();
        }
      };
      frame = requestAnimationFrame(tick);
    };
    void run().catch((error) => {
      console.warn('Rive king unavailable', error);
      finish();
    });
    return () => {
      finished = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      player?.dispose();
      king?.style.removeProperty('visibility');
      canvas.parentElement?.style.removeProperty('--stomp-dim');
      window.removeEventListener('keydown', skip, true);
      reduced.removeEventListener('change', finish);
    };
  }, [arenaRef, side, slot, kingSquare, reducedFx]);

  return createPortal(
    <button type="button" className="king-stomp" onClick={props.onFinish} aria-label="Skip king reward">
      <canvas ref={canvasRef} width={448} height={448} />
    </button>,
    document.body,
  );
}
