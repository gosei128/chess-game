import { useCallback, useEffect, useRef, useState } from 'react';
import type { MoveRecord, PieceColor } from '@arcade-chess/shared';
import { scanSecondShot, type SecondShot } from '../lib/secondShot';

const mode = import.meta.env.VITE_SECOND_SHOT ?? 'on';
type Event = 'completed' | 'eligible' | 'opened' | 'attempted' | 'solved' | 'revealed' | 'rematched';

export function useSecondShot(finishedSingle: boolean, moves: MoveRecord[], player: PieceColor, paused: boolean) {
  const [shot, setShot] = useState<SecondShot | null>(null);
  const [open, setOpen] = useState(false);
  const counted = useRef(new Set<Event>());
  const endedAt = useRef(0);
  const scanned = useRef(false);
  const count = useCallback((event: Event) => {
    if (counted.current.has(event) || (event === 'solved' && counted.current.has('revealed'))) return;
    counted.current.add(event);
    try {
      const key = 'arcade-chess:second-shot:' + mode + ':' + event;
      localStorage.setItem(key, String((Number(localStorage.getItem(key)) || 0) + 1));
    } catch { /* Local pilot counts are optional. */ }
  }, []);

  useEffect(() => {
    if (!finishedSingle || mode === 'off' || paused || scanned.current) return;
    endedAt.current ||= Date.now();
    count('completed');
    return scanSecondShot({ moves, player }, result => {
      scanned.current = true;
      if (!result) return;
      count('eligible');
      if (mode !== 'control') setShot(result);
    });
  }, [finishedSingle, moves, player, paused, count]);

  return {
    shot, open, count,
    show() { count('opened'); setOpen(true); },
    close() { setOpen(false); },
    rematch() {
      if (counted.current.has('eligible') && Date.now() - endedAt.current <= 120000) count('rematched');
    },
  };
}
