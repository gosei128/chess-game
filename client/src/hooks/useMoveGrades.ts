import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_POSITION } from 'chess.js';
import type { MoveRecord, PieceColor } from '@arcade-chess/shared';
import { gradeMoveFallback, type MoveQuality } from '../lib/moveQuality';
import { createBrowserStockfishTransport, StockfishClient } from '../lib/stockfishClient';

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
) {
  const clientRef = useRef<StockfishClient | null>(null);
  const processedRef = useRef(online?.initialPly ?? 0);
  const queuedRef = useRef<Set<number>>(new Set());
  const genRef = useRef(0);

  const [grades, setGrades] = useState<Record<number, MoveQuality>>({});
  const [burst, setBurst] = useState<number | null>(null);
  const finish = useCallback(() => setBurst(null), []);

  const current = useRef({ enabled, ply: moves.length });
  current.current = { enabled, ply: moves.length };

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    let client: StockfishClient | null = null;
    try {
      client = new StockfishClient(createBrowserStockfishTransport());
      clientRef.current = client;
      // Warm up the starting position so ply 1 grades with a single search.
      void client.evaluatePosition(DEFAULT_POSITION).catch(() => {});
    } catch {
      clientRef.current = null;
    }
    return () => {
      genRef.current += 1;
      client?.terminate();
      clientRef.current = null;
    };
  }, []);

  const enqueueMove = useCallback((fenBefore: string, move: MoveRecord, allowBurst: boolean) => {
    if (queuedRef.current.has(move.ply)) return;
    queuedRef.current.add(move.ply);

    const generation = genRef.current;
    const applyQuality = (quality: MoveQuality | undefined) => {
      if (!quality || genRef.current !== generation) return;
      setGrades((prev) => (prev[move.ply] === quality ? prev : { ...prev, [move.ply]: quality }));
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
  }, []);

  useEffect(() => {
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
  }, [moves, online?.player, online?.initialPly, online?.spectator, online?.gameOver, enqueueMove]);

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
