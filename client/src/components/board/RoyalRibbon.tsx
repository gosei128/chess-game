import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import type { PieceColor, PieceType } from '@arcade-chess/shared';
import { checkmateLabel } from './checkmateScene';
import type { createRibbonPlayer } from './royalRibbonRuntime';

export interface RibbonHandle {
  showAt: (seconds: number) => void;
}

interface RibbonProps {
  ref: Ref<RibbonHandle>;
  winner: PieceColor;
  piece: PieceType;
  settled: boolean;
}

export function RoyalRibbon({ ref, winner, piece, settled }: RibbonProps) {
  const label = checkmateLabel(winner, piece);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLDivElement>(null);
  const player = useRef<Awaited<ReturnType<typeof createRibbonPlayer>> | null>(null);
  const elapsed = useRef<number | null>(null);

  // Drive the Rive timeline from the finisher clock, including hitstop and skips.
  const showAt = (seconds: number) => {
    elapsed.current = seconds;
    if (!fallback.current) return;
    if (player.current) {
      try {
        player.current.draw(seconds);
        fallback.current.hidden = true;
        return;
      } catch {
        player.current.dispose();
        player.current = null;
      }
    }
    fallback.current.hidden = false;
  };
  useImperativeHandle(ref, () => ({ showAt }), []);

  useEffect(() => {
    let cancelled = false;
    const surface = canvas.current!;
    void import('./royalRibbonRuntime')
      .then(({ createRibbonPlayer }) => cancelled ? null : createRibbonPlayer(surface, label))
      .then((instance) => {
        if (cancelled) return instance?.dispose();
        player.current = instance;
        if (elapsed.current !== null) showAt(elapsed.current);
      })
      .catch(() => {
        // The text fallback stays available even if WebAssembly cannot load.
      });
    return () => {
      cancelled = true;
      player.current?.dispose();
      player.current = null;
    };
  }, [label]);

  useEffect(() => {
    if (settled) showAt(Infinity);
  }, [settled]);

  return (
    <div className="royal-ribbon" role="img" aria-label={`Checkmate! ${label}`}>
      <canvas ref={canvas} width={960} height={540} />
      <div ref={fallback} hidden className="royal-ribbon-fallback">
        CHECKMATE!
        <small>{label}</small>
      </div>
    </div>
  );
}
