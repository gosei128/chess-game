import { useEffect, useRef } from 'react';
import type { PieceType, Square } from '@arcade-chess/shared';
import { drawVolt, type VoltOrigin } from './voltScene';

interface VoltBurstProps {
  square: Square;
  piece: PieceType;
  pieceSet: string;
  onFinish: () => void;
}

function focusPoint(piece: PieceType, pieceSet: string): [number, number] {
  if (piece === 'n') {
    if (pieceSet === 'cburnett') return [-.185, -.16];
    return [-.046, pieceSet === 'arcade' ? -.16 : -.143];
  }
  return [0, piece === 'q' ? -.08 : -.16];
}

export function VoltBurst({ square, piece, pieceSet, onFinish }: VoltBurstProps) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current!;
    const ctx = surface.getContext('2d');
    const target = surface.closest('.board-pov-stage, .volt-preview-board')?.querySelector<HTMLImageElement>(
      '[data-square="' + square + '"] .board-piece-img',
    );
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!ctx || !target || reduced.matches) {
      onFinish();
      return;
    }

    let frame = 0;
    const play = () => {
      const bounds = surface.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      if (!bounds.height || !rect.width || !target.naturalWidth) return onFinish();
      const scale = 540 / bounds.height;
      const density = Math.min(window.devicePixelRatio, 2);
      surface.width = Math.round(bounds.width * density);
      surface.height = Math.round(bounds.height * density);
      const start: VoltOrigin = {
        x: (rect.left + rect.width / 2 - bounds.left) * scale,
        y: (rect.top + rect.height / 2 - bounds.top) * scale,
        size: rect.width * scale,
        focus: focusPoint(piece, pieceSet),
        porcelainKnight: piece === 'n' && pieceSet === 'porcelain',
      };
      const started = performance.now();
      target.style.visibility = 'hidden';
      const render = () => {
        // The board's normal dash has already carried the piece to its square.
        const t = .27 + (performance.now() - started) / 1000;
        if (t >= 2.52) return onFinish();
        drawVolt(ctx, target, start, t);
        frame = requestAnimationFrame(render);
      };
      render();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onFinish();
      }
    };
    // The preview dialog opens in its parent's effect. Measure after it has layout.
    const schedule = () => { frame = requestAnimationFrame(play); };
    if (target.complete) schedule();
    else target.addEventListener('load', schedule);
    target.addEventListener('error', onFinish);
    window.addEventListener('keydown', escape, true);
    reduced.addEventListener('change', onFinish);
    return () => {
      cancelAnimationFrame(frame);
      target.style.removeProperty('visibility');
      target.removeEventListener('load', schedule);
      target.removeEventListener('error', onFinish);
      window.removeEventListener('keydown', escape, true);
      reduced.removeEventListener('change', onFinish);
    };
  }, [square, piece, pieceSet, onFinish]);

  return (
    <button className="volt-burst" type="button" onClick={onFinish}
      aria-label="Brilliant move! Skip Volt animation">
      <canvas ref={canvas} />
    </button>
  );
}
