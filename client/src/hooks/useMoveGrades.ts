import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_POSITION } from 'chess.js';
import type { MoveRecord, PieceColor } from '@arcade-chess/shared';
import { gradeMoveFallback, type MoveQuality } from '../lib/moveQuality';
import { acquireGradingStockfish, releaseGradingStockfish, type StockfishClient } from '../lib/stockfishClient';
import { scheduleIdleTask } from '../lib/idlePreload';

export interface OnlineGradeContext {
  player: PieceColor;
  initialPly: number;
  spectator: boolean;
  gameOver?: boolean;
}

export function useMoveGrades(
  moves: MoveRecord[],
  enabled: boolean,
  online: OnlineGradeContext | null,
  engineEnabled = false,
  onLiveGrade?: (ply: number, quality: MoveQuality) => void,
) {
  const clientRef = useRef<StockfishClient | null>(null);
  const processedRef = useRef(online?.initialPly ?? 0);
  const queuedRef = useRef<Set<number>>(new Set());
  const genRef = useRef(0);
  const delayTimersRef = useRef<Set<number>>(new Set());
  const onLiveGradeRef = useRef(onLiveGrade);
  onLiveGradeRef.current = onLiveGrade;

  const [grades, setGrades] = useState<Record<number, MoveQuality>>({});
  const [burst, setBurst] = useState<number | null>(null);
  const finish = useCallback(() => setBurst(null), []);

  const current = useRef({ enabled, ply: moves.length });
  current.current = { enabled, ply: moves.length };

  useEffect(() => {
    if (!engineEnabled || typeof Worker === 'undefined') {
      clientRef.current = null;
      return;
    }
    const client = acquireGradingStockfish();
    clientRef.current = client;
    // Defer starting-position warm-up to browser idle time so match entrance stays smooth.
    const cancelWarmup = client
      ? scheduleIdleTask(() => {
          void client.evaluatePosition(DEFAULT_POSITION).catch(() => {});
        }, 1200)
      : () => {};
    return () => {
      cancelWarmup();
      for (const timer of delayTimersRef.current) window.clearTimeout(timer);
      delayTimersRef.current.clear();
      genRef.current += 1;
      clientRef.current = null;
      if (client) releaseGradingStockfish();
    };
  }, [engineEnabled]);

  const enqueueMove = useCallback(
    (fenBefore: string, move: MoveRecord, allowBurst: boolean) => {
      if (!engineEnabled || queuedRef.current.has(move.ply)) return;
      queuedRef.current.add(move.ply);

      const generation = genRef.current;
      const applyQuality = (quality: MoveQuality | undefined) => {
        if (!quality || genRef.current !== generation) return;
        setGrades((prev) => (prev[move.ply] === quality ? prev : { ...prev, [move.ply]: quality }));
        if (allowBurst && current.current.ply === move.ply) {
          onLiveGradeRef.current?.(move.ply, quality);
        }
        if (
          allowBurst &&
          quality === 'brilliant' &&
          current.current.enabled &&
          current.current.ply === move.ply &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          setBurst(move.ply);
        }
      };

      const runGrade = () => {
        if (genRef.current !== generation) return;
        const client = clientRef.current;
        if (!client) {
          applyQuality(gradeMoveFallback(move));
          return;
        }
        client
          .gradeMove(fenBefore, move)
          .then((quality) => applyQuality(quality))
          .catch(() => {
            if (genRef.current !== generation) return;
            applyQuality(gradeMoveFallback(move));
          });
      };

      // Defer live Stockfish search until after the ~470ms move dash animation settles
      // so WASM CPU work never drops frames during piece motion.
      const timer = window.setTimeout(() => {
        delayTimersRef.current.delete(timer);
        runGrade();
      }, allowBurst ? 500 : 120);
      delayTimersRef.current.add(timer);
    },
    [engineEnabled],
  );

  useEffect(() => {
    if (!engineEnabled) {
      processedRef.current = moves.length;
      return;
    }
    // Handle game reset / rematch cleanly.
    if (moves.length === 0) {
      if (processedRef.current > 0 || queuedRef.current.size > 0) {
        genRef.current += 1;
        processedRef.current = 0;
        queuedRef.current.clear();
        setGrades({});
        setBurst(null);
      }
      return;
    }

    if (moves.length < processedRef.current) {
      genRef.current += 1;
      processedRef.current = 0;
      queuedRef.current.clear();
      setGrades({});
      setBurst(null);
    }

    // After an online Friend match ends, grade any remaining moves for full post-game review.
    if (online?.gameOver) {
      for (let i = 0; i < moves.length; i++) {
        const move = moves[i];
        const fenBefore = i === 0 ? DEFAULT_POSITION : moves[i - 1].fenAfter;
        enqueueMove(fenBefore, move, false);
      }
      processedRef.current = moves.length;
      return;
    }

    const latest = moves.at(-1);
    if (!latest || latest.ply <= processedRef.current) return;

    const live = latest.ply === processedRef.current + 1;
    const prevProcessed = processedRef.current;
    processedRef.current = latest.ply;

    // Never replay a reconnect backlog or supply hints about a live opponent's errors.
    if (online && (!live || online.spectator || latest.color !== online.player)) return;

    // In local games, if multiple plies arrived together, grade each in order so cache stays warm.
    const startIdx = Math.max(0, prevProcessed);
    for (let i = startIdx; i < moves.length; i++) {
      const move = moves[i];
      const fenBefore = i === 0 ? DEFAULT_POSITION : moves[i - 1].fenAfter;
      enqueueMove(fenBefore, move, i === moves.length - 1);
    }
  }, [moves, online?.player, online?.initialPly, online?.spectator, online?.gameOver, enqueueMove, engineEnabled]);

  const active = enabled && burst !== null && burst === moves.length;
  useEffect(() => {
    if (!active) {
      finish();
      return;
    }
    // Do not leave a local clock or bot waiting if rendering is interrupted.
    const timeout = window.setTimeout(finish, 3200);
    return () => window.clearTimeout(timeout);
  }, [active, finish, burst]);

  return { grades, active, finish };
}
