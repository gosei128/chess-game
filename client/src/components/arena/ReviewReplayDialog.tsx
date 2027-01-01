import type { SecondShot } from '../../lib/secondShot';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  FastForward,
  FlaskConical,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Undo2,
  X,
} from 'lucide-react';
import {
  findKingSquare,
  getPieceAssetPath,
  PIECE_VALUES,
  type GameResult,
  type PendingPromotion,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
  type UserPreferences,
} from '@arcade-chess/shared';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { analyzeGameAsync } from '../../lib/botEngine';
import {
  analyzePositionStockfish,
  refineGameWithStockfish,
} from '../../lib/stockfishClient';
import { PIECE_DISPLAY_NAMES } from '../../lib/boardArrows';
import type { ArchivedMatch } from '../../lib/matchArchive';
import type { MoveQuality } from '../../lib/moveQuality';
import {
  buildPgn,
  computeReviewStats,
  findNextKeyMoment,
  formatEvalLabel,
  type PositionEval,
} from '../../lib/pgn';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard } from '../board/ChessBoard';
import { MoveHistory } from '../hud/MoveHistory';
import { Dialog } from '../hud/NavOverlays';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { buildSimonHighlights, solvesHighlight, type Highlight } from '../../lib/simonReview';
import { SimonReview } from './SimonReview';

const noGrades: Record<number, MoveQuality> = {};

interface VariationMove {
  from: Square;
  to: Square;
  san: string;
  piece: PieceType;
  color: PieceColor;
  captured?: PieceType;
  promotion?: PromotionPiece;
  isCastle?: 'kingside' | 'queenside';
  isEnPassant?: boolean;
  isCheckmate: boolean;
  fenAfter: string;
  moveNumber: number;
}

interface ReviewReplayDialogProps {
  match: Omit<ArchivedMatch, 'result'> & { result: GameResult | null; startFen?: string };
  preferences: UserPreferences;
  onClose: () => void;
  title?: string;
  initialPly?: number;
  startWithHighlights?: boolean;
  onBoardReview?: () => void;
  grades?: Record<number, MoveQuality>;
  /** True during an active unfinished online match: hides engine evals & disables What-If sandbox. */
  fairPlayLock?: boolean;
  secondShot?: {
    shot: SecondShot;
    count: (event: 'attempted' | 'solved' | 'revealed') => void;
    rematch: () => void;
  };
}

export function ReviewReplayDialog({
  match,
  preferences,
  onClose,
  title = 'Match Review',
  initialPly,
  grades: externalGrades = noGrades,
  startWithHighlights = true,
  onBoardReview,
  fairPlayLock = false,
  secondShot,
}: ReviewReplayDialogProps) {
  const defaultPly =
    initialPly !== undefined
      ? Math.max(0, Math.min(match.moves.length, initialPly))
      : match.moves.length > 0
        ? 1
        : 0;
  const [replayPly, setPly] = useState<number>(defaultPly);
  const canCoach = Boolean(match.result && match.moves.length && !fairPlayLock && !secondShot);
  const [guided, setGuided] = useState(canCoach && startWithHighlights);
  const [moments, setMoments] = useState<Highlight[] | null>(null);
  const [index, setIndex] = useState(0);
  const [retry, setRetry] = useState(false);
  const coaching = guided && canCoach;
  const moment = coaching ? moments?.[index] : undefined;
  const ply = moment ? moment.ply - (retry ? 1 : 0) : replayPly;
  const [orientation, setOrientation] = useState<PieceColor>(match.playerColor);
  const [autoPlay, setAutoPlay] = useState(false);
  const [evals, setEvals] = useState<PositionEval[]>([]);
  const [coachEvals, setCoachEvals] = useState<PositionEval[]>([]);
  const [analyzing, setAnalyzing] = useState(!fairPlayLock);
  const [engineLabel, setEngineLabel] = useState<'Fast' | 'SF19'>('Fast');
  const [copied, setCopied] = useState<'pgn' | 'fen' | ''>('');

  // What-If / Explore Counter-Move Sandbox state
  const [variationMoves, setVariationMoves] = useState<VariationMove[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [showBestArrow, setShowBestArrow] = useState(false);
  const [varEval, setVarEval] = useState<PositionEval | null>(null);
  const [varAnalyzing, setVarAnalyzing] = useState(false);

  const [revealed, setRevealed] = useState(false);
  const canExplore = !fairPlayLock;
  const isExploring = canExplore && variationMoves.length > 0;

  useEffect(() => {
    if (fairPlayLock || secondShot) {
      setEvals([]);
      setAnalyzing(false);
      return;
    }
    let cancelled = false;
    let fallback: number | undefined;
    setAnalyzing(true);
    setEngineLabel('Fast');
    const startFen = match.startFen ?? new Chess().fen();
    const fens = [startFen, ...match.moves.map((m) => m.fenAfter)];
    void analyzeGameAsync(fens).then((baseline) => {
      if (cancelled) return;
      setEvals(baseline);
      setAnalyzing(false);
      // Use a complete Stockfish pass for short games. Long games and devices
      // without WASM can start with the worker's complete pass instead.
      fallback = window.setTimeout(() => setCoachEvals(baseline), 1800);
      let complete = baseline;
      // Progressively upgrade review evals & accuracy to Stockfish 19 WASM
      void refineGameWithStockfish(
        fens,
        baseline,
        (upgraded, count) => {
          if (cancelled) return;
          if (count === fens.length) complete = upgraded;
          setEvals(upgraded);
          setEngineLabel('SF19');
        },
        () => cancelled,
      ).finally(() => {
        window.clearTimeout(fallback);
        if (!cancelled) setCoachEvals(complete);
      });
    });
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, [match.moves, match.startFen, fairPlayLock, secondShot]);

  // Freeze one pass for the tour. A background engine update must never
  // change the answer while a player is solving a position.
  useEffect(() => {
    if (!coaching || moments || coachEvals.length !== match.moves.length + 1) return;
    setMoments(buildSimonHighlights(match.moves, match.playerColor, coachEvals, externalGrades, match.startFen));
  }, [coaching, moments, match.moves, match.playerColor, match.startFen, coachEvals, externalGrades]);

  // Evaluate the live What-If variation position with Stockfish 19 (fast worker fallback)
  const lastVarFen = variationMoves.length > 0 ? variationMoves[variationMoves.length - 1].fenAfter : null;
  useEffect(() => {
    if (coaching || secondShot || !canExplore || !lastVarFen) {
      setVarEval(null);
      setVarAnalyzing(false);
      return;
    }
    let cancelled = false;
    setVarAnalyzing(true);
    void (async () => {
      const sfRes = await analyzePositionStockfish(lastVarFen);
      if (cancelled) return;
      if (sfRes) {
        setVarEval(sfRes);
        setEngineLabel('SF19');
        setVarAnalyzing(false);
        return;
      }
      const fallback = await analyzeGameAsync([lastVarFen]);
      if (cancelled) return;
      setVarEval(fallback[0] ?? null);
      setVarAnalyzing(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [canExplore, lastVarFen, secondShot, coaching]);

  // Auto-Play replay timer
  useEffect(() => {
    if (!autoPlay || isExploring) return;
    if (ply >= match.moves.length) {
      setAutoPlay(false);
      return;
    }
    const id = window.setTimeout(() => {
      setPly((prev) => {
        const next = Math.min(match.moves.length, prev + 1);
        const move = match.moves[next - 1];
        if (move) {
          if (move.isCheckmate) soundEngine.playCheckmate(preferences.soundEnabled);
          else if (move.captured) soundEngine.playCapture(preferences.soundEnabled);
          else soundEngine.playMove(preferences.soundEnabled);
        }
        if (next >= match.moves.length) setAutoPlay(false);
        return next;
      });
    }, 780);
    return () => window.clearTimeout(id);
  }, [autoPlay, isExploring, ply, match.moves, preferences.soundEnabled]);

  const clearVariation = useCallback(() => {
    setVariationMoves([]);
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, []);

  const jumpTo = useCallback(
    (nextPly: number) => {
      setAutoPlay(false);
      clearVariation();
      setPly(Math.max(0, Math.min(match.moves.length, nextPly)));
    },
    [clearVariation, match.moves.length],
  );

  useEffect(() => {
    if (secondShot || coaching) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (variationMoves.length > 0) {
          setVariationMoves((prev) => prev.slice(0, -1));
          setSelectedSquare(null);
          setPendingPromotion(null);
        } else {
          setAutoPlay(false);
          setPly((p) => Math.max(0, p - 1));
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (variationMoves.length === 0) {
          setAutoPlay(false);
          setPly((p) => Math.min(match.moves.length, p + 1));
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpTo(match.moves.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (variationMoves.length > 0) return;
        setAutoPlay((playing) => {
          if (!playing && ply >= match.moves.length) setPly(0);
          return !playing;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jumpTo, match.moves.length, ply, variationMoves.length, secondShot, coaching]);

  const baseFen = useMemo(() => {
    const target = ply > 0 ? match.moves[ply - 1] : null;
    return target ? target.fenAfter : match.startFen ?? new Chess().fen();
  }, [match.moves, match.startFen, ply]);

  const activeFen = lastVarFen ?? baseFen;

  const snapshot = useMemo(() => {
    const chess = new Chess(activeFen);
    const pieces = new Map<Square, BoardPieceCell>();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell) {
          pieces.set(cell.square as Square, {
            color: cell.color as PieceColor,
            type: cell.type as PieceType,
          });
        }
      }
    }
    const checkedKing = chess.inCheck()
      ? findKingSquare(chess, chess.turn() as PieceColor)
      : null;

    let last: LastMoveInfo | null = null;
    if (variationMoves.length > 0) {
      const vm = variationMoves[variationMoves.length - 1];
      last = {
        from: vm.from,
        to: vm.to,
        piece: vm.piece,
        color: vm.color,
        captured: vm.captured,
        promotion: vm.promotion,
        isCastle: vm.isCastle,
        isEnPassant: vm.isEnPassant,
        ply: ply + variationMoves.length,
      };
    } else if (ply > 0) {
      const target = match.moves[ply - 1];
      if (target) {
        last = {
          from: target.from,
          to: target.to,
          piece: target.piece,
          color: target.color,
          captured: target.captured,
          promotion: target.promotion,
          isCastle: target.isCastle,
          isEnPassant: target.isEnPassant,
          ply: target.ply,
        };
      }
    }

    return {
      chess,
      pieces,
      checkedKing,
      last,
      fen: chess.fen(),
      turn: chess.turn() as PieceColor,
      isCheckmate: chess.isCheckmate(),
      isDraw: chess.isDraw(),
    };
  }, [activeFen, match.moves, ply, variationMoves]);

  // Legal targets for the interactive What-If sandbox board
  const legalTargets = useMemo(() => {
    const map = new Map<Square, LegalTargetInfo>();
    if (!canExplore || !selectedSquare || snapshot.isCheckmate || snapshot.isDraw) return map;
    for (const m of snapshot.chess.moves({ square: selectedSquare, verbose: true })) {
      const to = m.to as Square;
      if (!map.has(to)) {
        map.set(to, {
          to,
          isCapture: Boolean(m.captured) || m.flags.includes('e'),
          isPromotion: Boolean(m.promotion),
        });
      }
    }
    return map;
  }, [canExplore, selectedSquare, snapshot]);

  const applyExploreMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece, reveal = false): boolean => {
      if (!canExplore || (coaching && !retry) || ((coaching || secondShot) && isExploring && !reveal)) return false;
      const sim = new Chess(reveal ? baseFen : activeFen);
      const verboseMoves = sim.moves({ square: from, verbose: true }).filter((m) => m.to === to);
      if (verboseMoves.length === 0) return false;

      if (!promotion && verboseMoves.some((m) => Boolean(m.promotion))) {
        setPendingPromotion({ from, to, color: sim.turn() as PieceColor });
        setSelectedSquare(null);
        return false;
      }

      const applied = sim.move({ from, to, promotion: promotion ?? 'q' });
      if (!applied) return false;

      setAutoPlay(false);
      setSelectedSquare(null);
      setPendingPromotion(null);

      if (sim.isCheckmate()) soundEngine.playCheckmate(preferences.soundEnabled);
      else if (applied.captured) soundEngine.playCapture(preferences.soundEnabled);
      else soundEngine.playMove(preferences.soundEnabled);

      const moveNumber = Math.floor((ply + variationMoves.length) / 2) + 1;
      if (coaching) {
        setRevealed(reveal);
      } else if (secondShot) {
        if (reveal) {
          secondShot.count('revealed');
          setRevealed(true);
        } else {
          secondShot.count('attempted');
          if (sim.isCheckmate()) secondShot.count('solved');
        }
      }
      setVariationMoves((prev) => [
        ...(secondShot || coaching ? [] : prev),
        {
          from: applied.from as Square,
          to: applied.to as Square,
          san: applied.san,
          piece: applied.piece as PieceType,
          color: applied.color as PieceColor,
          captured: applied.captured as PieceType | undefined,
          promotion: applied.promotion as PromotionPiece | undefined,
          isCastle: applied.flags.includes('k')
            ? 'kingside'
            : applied.flags.includes('q')
              ? 'queenside'
              : undefined,
          isEnPassant: applied.flags.includes('e') || undefined,
          isCheckmate: sim.isCheckmate(),
          fenAfter: sim.fen(),
          moveNumber,
        },
      ]);
      return true;
    },
    [activeFen, baseFen, canExplore, coaching, retry, isExploring, secondShot, ply, preferences.soundEnabled, variationMoves.length],
  );

  const handleSelectSquare = useCallback(
    (square: Square) => {
      if (!canExplore || snapshot.isCheckmate || snapshot.isDraw) return;
      if (selectedSquare && legalTargets.has(square)) {
        applyExploreMove(selectedSquare, square);
        return;
      }
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }
      const p = snapshot.pieces.get(square);
      if (p && p.color === snapshot.turn) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [applyExploreMove, canExplore, legalTargets, selectedSquare, snapshot],
  );

  const summary = useMemo(
    () =>
      !fairPlayLock && evals.length === match.moves.length + 1
        ? computeReviewStats(match.moves, evals, externalGrades)
        : null,
    [evals, externalGrades, fairPlayLock, match.moves],
  );

  // Merge live Volt/Stockfish grades + post-game swing tags for the Move Ledger & Quality Tally
  const mergedGrades = useMemo(() => {
    const out: Record<number, MoveQuality> = { ...externalGrades };
    if (summary) {
      for (const [plyStr, tag] of Object.entries(summary.swingTags)) {
        const p = Number(plyStr);
        if (out[p]) continue;
        out[p] = tag === 'great' ? 'excellent' : tag;
      }
    }
    return out;
  }, [externalGrades, summary]);

  const qualityCounts = useMemo(() => {
    const counts = { brilliant: 0, best: 0, great: 0, blunder: 0 };
    for (const q of Object.values(mergedGrades)) {
      if (q === 'brilliant') counts.brilliant++;
      else if (q === 'best') counts.best++;
      else if (q === 'excellent') counts.great++;
      else if (q === 'blunder') counts.blunder++;
    }
    return counts;
  }, [mergedGrades]);

  const activeEval: PositionEval = isExploring
    ? (varEval ?? evals[ply] ?? { scoreCp: 0, mateIn: null })
    : (evals[ply] ?? { scoreCp: 0, mateIn: null });
  const activeMove = ply > 0 ? match.moves[ply - 1] : null;
  const activeVarMove = isExploring ? variationMoves[variationMoves.length - 1] : null;
  const activeTag = !isExploring && ply > 0 ? summary?.swingTags[ply] : undefined;
  const activeQuality = !isExploring && ply > 0 ? (mergedGrades[ply] ?? activeTag) : undefined;
  const lastSoundPlyRef = useRef<number>(ply);

  // Play Brilliant / Blunder ("Huh?") callout when stepping onto a graded move in Review Studio
  useEffect(() => {
    if (coaching || isExploring || ply <= 0 || ply === lastSoundPlyRef.current) return;
    lastSoundPlyRef.current = ply;
    if (activeQuality === 'brilliant') {
      soundEngine.playBrilliant(preferences.soundEnabled);
    } else if (activeQuality === 'blunder') {
      soundEngine.playBlunder(preferences.soundEnabled);
    }
  }, [activeQuality, isExploring, ply, preferences.soundEnabled, coaching]);

  // Best-move / Counter-move arrow:
  // - While exploring a What-If variation: always show the engine's best counter-move / follow-up!
  // - In game replay: show when user toggles "Best Move" OR on a blunder/inaccuracy!
  const bestMoveHint = useMemo(() => {
    if (fairPlayLock) return null;
    if (isExploring) {
      return varEval?.bestMove ?? null;
    }
    if (showBestArrow) {
      return evals[ply]?.bestMove ?? null;
    }
    if (ply <= 0) return null;
    if (activeTag !== 'blunder' && activeTag !== 'inaccuracy') return null;
    const rec = evals[ply - 1]?.bestMove;
    const played = match.moves[ply - 1];
    if (!rec || !played) return null;
    if (rec.from === played.from && rec.to === played.to) return null;
    return rec;
  }, [activeTag, evals, fairPlayLock, isExploring, match.moves, ply, showBestArrow, varEval]);

  // Identify the exact piece for the recommended arrow
  const bestMovePiece = useMemo(() => {
    if (!bestMoveHint) return null;
    // When exploring or toggled "Best Move" for current position, look up on the CURRENT board;
    // when correcting a blunder/inaccuracy that was just played, look up on the PRE-move board.
    const lookupFen =
      isExploring || showBestArrow
        ? activeFen
        : ply > 1
          ? match.moves[ply - 2]?.fenAfter
          : undefined;
    const sim = new Chess(lookupFen);
    const p = sim.get(bestMoveHint.from);
    return p ? { color: p.color as PieceColor, type: p.type as PieceType } : null;
  }, [activeFen, bestMoveHint, isExploring, match.moves, ply, showBestArrow]);

  // Engine best counter available to play immediately on the current position
  const playableCounter = useMemo(() => {
    if (!canExplore || snapshot.isCheckmate || snapshot.isDraw) return null;
    return isExploring ? (varEval?.bestMove ?? null) : (evals[ply]?.bestMove ?? null);
  }, [canExplore, evals, isExploring, ply, snapshot.isCheckmate, snapshot.isDraw, varEval]);

  const handlePlayBestCounter = useCallback(() => {
    if (!playableCounter) return;
    applyExploreMove(playableCounter.from, playableCounter.to, playableCounter.promotion);
  }, [applyExploreMove, playableCounter]);

  // Track captured pieces up to the current ply (+ variation moves!)
  const capturedAtPly = useMemo(() => {
    const byWhite: PieceType[] = [];
    const byBlack: PieceType[] = [];
    for (let i = 0; i < Math.min(ply, match.moves.length); i++) {
      const m = match.moves[i];
      if (!m.captured) continue;
      if (m.color === 'w') byWhite.push(m.captured);
      else byBlack.push(m.captured);
    }
    for (const vm of variationMoves) {
      if (!vm.captured) continue;
      if (vm.color === 'w') byWhite.push(vm.captured);
      else byBlack.push(vm.captured);
    }
    const sortByVal = (a: PieceType, b: PieceType) => PIECE_VALUES[b] - PIECE_VALUES[a];
    byWhite.sort(sortByVal);
    byBlack.sort(sortByVal);
    return { w: byWhite, b: byBlack };
  }, [match.moves, ply, variationMoves]);

  // Human-friendly Move Coach Callout copy
  const coachVerdict = useMemo(() => {
    if (isExploring && activeVarMove) {
      const pName = PIECE_DISPLAY_NAMES[activeVarMove.piece];
      const lbl = `${activeVarMove.moveNumber}.${activeVarMove.color === 'b' ? '.. ' : ' '}${activeVarMove.san}`;
      if (activeVarMove.isCheckmate) {
        return {
          badge: '🧪 MATE',
          tone: 'brilliant' as const,
          headline: `What-If: ${pName} · ${lbl} delivers checkmate!`,
          detail: 'Winning alternative line found.',
        };
      }
      return {
        badge: '🧪 WHAT-IF',
        tone: 'brilliant' as const,
        headline: `${pName} · ${lbl} (${activeVarMove.from} → ${activeVarMove.to})`,
        detail: varAnalyzing
          ? 'Evaluating best counter-move…'
          : bestMoveHint
            ? `Best counter: ${bestMovePiece ? PIECE_DISPLAY_NAMES[bestMovePiece.type] + ' ' : ''}${bestMoveHint.from} → ${bestMoveHint.to}`
            : `Line eval: ${formatEvalLabel(activeEval)}`,
      };
    }

    if (!activeMove) {
      return {
        badge: 'START',
        tone: 'neutral' as const,
        headline: 'Starting position',
        detail: fairPlayLock
          ? 'Live online match — Explore & Engine unlock after match.'
          : match.opening
            ? `Opening: ${match.opening} · Drag any piece to explore lines`
            : 'Drag any piece on the board to explore alternate moves.',
      };
    }

    const pieceName = PIECE_DISPLAY_NAMES[activeMove.piece];
    const moveLabel = `${activeMove.moveNumber}.${activeMove.color === 'b' ? '.. ' : ' '}${activeMove.san}`;
    if (activeMove.isCheckmate) {
      return {
        badge: '# MATE',
        tone: 'best' as const,
        headline: `${pieceName} · ${moveLabel} delivers checkmate!`,
        detail: canExplore
          ? 'Step 1 move back to test defensive counters!'
          : `${activeMove.color === 'w' ? match.whiteName : match.blackName} closes out the match.`,
      };
    }
    if (fairPlayLock || secondShot) {
      return {
        badge: `PLY ${ply}`,
        tone: 'neutral' as const,
        headline: `${pieceName} · ${moveLabel} (${activeMove.from} → ${activeMove.to})`,
        detail: 'Live online match · Engine hints unlock after game ends.',
      };
    }
    if (showBestArrow && bestMoveHint) {
      return {
        badge: '★ HINT',
        tone: 'best' as const,
        headline: `${pieceName} · ${moveLabel}`,
        detail: `Best reply: ${bestMovePiece ? PIECE_DISPLAY_NAMES[bestMovePiece.type] + ' ' : ''}${bestMoveHint.from} → ${bestMoveHint.to}`,
      };
    }
    if (activeTag === 'brilliant') {
      return {
        badge: '!! BRILLIANT',
        tone: 'brilliant' as const,
        headline: `${pieceName} · ${moveLabel} — Brilliant strike!`,
        detail: `Evaluation: ${formatEvalLabel(activeEval)} · Drag a piece to test replies`,
      };
    }
    if (activeTag === 'blunder') {
      return {
        badge: '?? BLUNDER',
        tone: 'blunder' as const,
        headline: `${pieceName} · ${moveLabel} swings the game`,
        detail: bestMoveHint
          ? `Best: ${bestMovePiece ? PIECE_DISPLAY_NAMES[bestMovePiece.type] + ' ' : ''}${bestMoveHint.from} → ${bestMoveHint.to}`
          : `Evaluation drops to ${formatEvalLabel(activeEval)}`,
      };
    }
    if (activeTag === 'inaccuracy') {
      return {
        badge: '?! INACCURACY',
        tone: 'inaccuracy' as const,
        headline: `${pieceName} · ${moveLabel} gives up an edge`,
        detail: bestMoveHint
          ? `Better: ${bestMovePiece ? PIECE_DISPLAY_NAMES[bestMovePiece.type] + ' ' : ''}${bestMoveHint.from} → ${bestMoveHint.to}`
          : `Evaluation: ${formatEvalLabel(activeEval)}`,
      };
    }
    if (activeTag === 'great') {
      return {
        badge: '! GREAT',
        tone: 'best' as const,
        headline: `${pieceName} · ${moveLabel} — Sharp move!`,
        detail: `Evaluation: ${formatEvalLabel(activeEval)}`,
      };
    }
    return {
      badge: '★ SOLID',
      tone: 'best' as const,
      headline: `${pieceName} · ${moveLabel} (${activeMove.from} → ${activeMove.to})`,
      detail: `Evaluation: ${formatEvalLabel(activeEval)} · Drag a piece to test counters`,
    };
  }, [
    activeEval,
    activeMove,
    activeTag,
    activeVarMove,
    bestMoveHint,
    bestMovePiece,
    canExplore,
    fairPlayLock,
    isExploring,
    match.blackName,
    match.opening,
    match.whiteName,
    ply,
    showBestArrow,
    varAnalyzing,
  ]);

  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;

  function renderPlayerStrip(color: PieceColor) {
    const isWhite = color === 'w';
    const playerName = isWhite ? match.whiteName : match.blackName;
    const acc = !fairPlayLock && summary ? (isWhite ? summary.whiteAccuracy : summary.blackAccuracy) : null;
    const isWinner = match.result?.winner === color;
    const captured = capturedAtPly[color];
    const enemyColor: PieceColor = isWhite ? 'b' : 'w';
    return (
      <div className={'studio-player-strip' + (isWinner ? ' winner' : '')}>
        <span className="studio-player-left">
          <i className={'disc ' + color} />
          <strong title={playerName}>{playerName}</strong>
          {isWinner && <Crown className="studio-crown" aria-label="Winner" />}
          {captured.length > 0 && (
            <span className="studio-captured-row" aria-label={`Captured ${captured.length} pieces`}>
              {captured.slice(0, 10).map((type, idx) => (
                <img
                  key={`${type}-${idx}`}
                  className="studio-captured-piece"
                  src={getPieceAssetPath(enemyColor, type, preferences.pieceSet)}
                  alt={PIECE_DISPLAY_NAMES[type]}
                  draggable={false}
                />
              ))}
            </span>
          )}
        </span>
        {!fairPlayLock && (
          <span className={'studio-acc-pill ' + color}>
            {acc !== null ? `${acc}% Acc` : analyzing ? '…' : '—'}
          </span>
        )}
      </div>
    );
  }

  async function copyText(text: string, kind: 'pgn' | 'fen') {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(''), 1600);
    } catch {
      window.prompt(`Copy ${kind.toUpperCase()}`, text);
    }
  }

  const coachPieceColor: PieceColor = activeVarMove
    ? activeVarMove.color
    : activeMove
      ? activeMove.color
      : 'w';
  const coachPieceType: PieceType = activeVarMove
    ? activeVarMove.piece
    : activeMove
      ? activeMove.piece
      : 'k';
  const hasQualityTally =
    !fairPlayLock &&
    (qualityCounts.brilliant + qualityCounts.best + qualityCounts.great + qualityCounts.blunder > 0);

  function visit(next: number, practice = false) {
    clearVariation();
    setAutoPlay(false);
    setRevealed(false);
    setRetry(practice);
    setIndex(next);
  }

  const solved = Boolean(moment && activeVarMove && solvesHighlight(moment, activeVarMove));
  const board = (
    <ChessBoard
      boardPieces={snapshot.pieces}
      turn={snapshot.turn}
      orientation={orientation}
      pieceSet={preferences.pieceSet}
      boardTheme={preferences.boardTheme}
      trailFx={preferences.trailFx}
      selectedSquare={selectedSquare}
      legalTargets={legalTargets}
      lastMove={snapshot.last}
      hintArrow={coaching ? (!retry ? moment?.threat : null) : secondShot ? null : bestMoveHint}
      checkedKingSquare={snapshot.checkedKing}
      pendingPromotion={pendingPromotion}
      activePopup={null}
      shakeKey={0}
      pov3d={!coaching}
      leftEdgeSlot={
        !fairPlayLock && !secondShot && !coaching ? (
          <EvalBar
            evaluation={activeEval}
            orientation={orientation}
            analyzing={isExploring ? varAnalyzing : analyzing}
          />
        ) : null
      }
      reducedFx={preferences.reducedFx || !isExploring}
      disabled={(coaching && (!retry || isExploring)) || Boolean(secondShot && isExploring) || !canExplore || snapshot.isCheckmate || snapshot.isDraw}
      allowedColors={canExplore ? ['w', 'b'] : []}
      onSelectSquare={handleSelectSquare}
      onAttemptMove={(from, to) => applyExploreMove(from, to)}
      onConfirmPromotion={(piece) => {
        if (!pendingPromotion) return;
        applyExploreMove(pendingPromotion.from, pendingPromotion.to, piece);
      }}
      onCancelPromotion={() => setPendingPromotion(null)}
      onClearSelection={() => setSelectedSquare(null)}
    />
  );

  if (coaching) {
    return (
      <SimonReview
        board={board} moments={moments} index={index} retry={retry} solved={solved}
        attempted={activeVarMove?.san} revealed={revealed} reduced={preferences.reducedFx}
        visit={visit} onClose={onClose} onBoardReview={onBoardReview}
        onReveal={() => {
          const answer = moment?.solution;
          if (answer) applyExploreMove(answer.from, answer.to, answer.promotion, true);
        }}
        onReplay={() => {
          jumpTo(moment?.ply ?? replayPly);
          setGuided(false);
          setMoments(null);
          setRetry(false);
        }}
      />
    );
  }

  if (secondShot) {
    const { shot, rematch } = secondShot;
    const solved = snapshot.isCheckmate;
    const finish = shot.finish;
    return (
      <Dialog title="Second Shot" className="dialog-wide" onClose={onClose}>
        <div className="review-studio-grid items-center max-[860px]:gap-2 max-[860px]:[&_.studio-board-row]:mx-auto max-[860px]:[&_.studio-board-row]:w-[min(100%,46dvh)]">
          <div className="studio-board-row"><div className="studio-board-frame">{board}</div></div>
          <section className="grid gap-3.5 p-2 max-[860px]:gap-2 [&_b]:font-mono [&_b]:text-mint-lip [&_h2]:mt-0 [&_h2]:mb-2 [&_p]:m-0 [&_p]:leading-normal [&>strong]:font-mono [&>strong]:text-sm [&>strong]:font-bold [&>strong]:text-mint-lip">
            <strong>Move {shot.moveNumber} · {orientation === 'w' ? 'White' : 'Black'} to play</strong>
            <div role="status">
              <h2>{revealed ? 'The finish' : solved ? 'Checkmate!' : isExploring ? 'Simon can escape' : 'Find mate in one'}</h2>
              {solved ? (
                <p>You played <b>{shot.original}</b> in the game. {revealed ? 'One winning move is ' : 'You found '}
                  <b>{activeVarMove?.san}</b>.</p>
              ) : isExploring ? (
                <p>{activeVarMove?.san} doesn’t give mate. Try a different move.</p>
              ) : <p>One move ends the game. Can you find it?</p>}
            </div>
            {solved ? (
              <button className="primary" onClick={rematch}><RotateCw /> Rematch</button>
            ) : (
              <>
                {isExploring && <button className="primary" onClick={clearVariation}><RotateCcw /> Try again</button>}
                <button className="soft" onClick={() => applyExploreMove(finish.from, finish.to, finish.promotion, true)}>
                  <Lightbulb /> Show finish
                </button>
              </>
            )}
            <button className="soft" onClick={onClose}>Back to result</button>
            <small>Practice only · Your result and rewards stay the same.</small>
          </section>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={`${title} · ${match.whiteName} vs ${match.blackName}`}
      onClose={onClose}
      className="dialog-wide"
      hideHeader
    >
      <div className="review-studio-grid">
        {/* Left Column: Player Strips + Eval Bar + Interactive Explore Chessboard */}
        <div className="review-studio-left">
          {renderPlayerStrip(topColor)}
          <div className={'studio-board-row' + (!fairPlayLock ? ' has-eval' : '')}>
            <div className="studio-board-frame">
              {board}
            </div>
          </div>
          {renderPlayerStrip(bottomColor)}
        </div>

        {/* Right Column: Header, Eval Graph, Coach Callout, Explore Strip, Crisp Zebra Moves, Playback & Export */}
        <div className="review-studio-right">
          <div className="studio-head">
            <div className="studio-head-title">
              <div className="studio-title-row">
                <h2>{title}</h2>
                {canCoach && (
                  <button type="button" className="soft" onClick={() => { visit(0); setGuided(true); }}>
                    <Crown /> Simon’s highlights
                  </button>
                )}
                {!fairPlayLock && engineLabel === 'SF19' && (
                  <span className="studio-sf-badge" title="Analyzed with Stockfish 19 WASM">
                    SF 19
                  </span>
                )}
                {canExplore && (
                  <span
                    className={'studio-explore-badge' + (isExploring ? ' live' : '')}
                    title="Click or drag any piece on the board to test alternate moves & counters"
                  >
                    <FlaskConical />
                    {isExploring ? 'Exploring' : 'Explore On'}
                  </span>
                )}
              </div>
              {match.opening ? (
                <span className="opening-pill">
                  <b>{match.eco ?? 'ECO'}</b>
                  <span>{match.opening}</span>
                </span>
              ) : (
                <small className="studio-subtitle">
                  {Math.ceil(match.moves.length / 2)} moves · {match.result?.reason ?? 'In progress'}
                </small>
              )}
            </div>
            <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
              <X />
            </button>
          </div>

          {!fairPlayLock &&
            (evals.length > 1 ? (
              <EvalGraph
                evals={evals}
                swingTags={summary?.swingTags}
                activePly={ply}
                onSelectPly={jumpTo}
              />
            ) : (
              <div className="studio-graph-placeholder">Analyzing match in Web Worker…</div>
            ))}

          {/* Move Coach Callout with Piece Visual & Counter Action */}
          <div className={'studio-coach-card tone-' + coachVerdict.tone} role="status">
            <span className="studio-coach-piece" aria-hidden="true">
              <img
                src={getPieceAssetPath(coachPieceColor, coachPieceType, preferences.pieceSet)}
                alt=""
                draggable={false}
              />
            </span>
            <div className="studio-coach-copy">
              <div className="studio-coach-top-row">
                <span className={'studio-coach-badge ' + coachVerdict.tone}>
                  {coachVerdict.badge}
                </span>
                <strong title={coachVerdict.headline}>{coachVerdict.headline}</strong>
              </div>
              <small className="studio-coach-detail">
                {bestMoveHint && bestMovePiece ? (
                  <>
                    <img
                      className="inline-piece-mini"
                      src={getPieceAssetPath(
                        bestMovePiece.color,
                        bestMovePiece.type,
                        preferences.pieceSet,
                      )}
                      alt=""
                      draggable={false}
                    />
                    <span>{coachVerdict.detail}</span>
                  </>
                ) : activeVarMove?.captured || activeMove?.captured ? (
                  <>
                    <span>Captures</span>
                    <img
                      className="inline-piece-mini"
                      src={getPieceAssetPath(
                        coachPieceColor === 'w' ? 'b' : 'w',
                        (activeVarMove?.captured ?? activeMove?.captured)!,
                        preferences.pieceSet,
                      )}
                      alt=""
                      draggable={false}
                    />
                    <span>
                      {PIECE_DISPLAY_NAMES[(activeVarMove?.captured ?? activeMove?.captured)!]} ·{' '}
                      {coachVerdict.detail}
                    </span>
                  </>
                ) : (
                  <span>{coachVerdict.detail}</span>
                )}
              </small>
            </div>
            {canExplore && !isExploring && snapshot.isCheckmate && ply > 0 ? (
              <button
                type="button"
                className="primary studio-try-counter-btn"
                onClick={() => {
                  jumpTo(Math.max(0, ply - 1));
                  setShowBestArrow(true);
                }}
                title="Step 1 move back before checkmate and test defensive counters"
              >
                <FlaskConical />
                Try Counter
              </button>
            ) : !fairPlayLock ? (
              <span className="review-eval-pill">{formatEvalLabel(activeEval)}</span>
            ) : null}
          </div>

          {/* Active What-If Variation Bar (when experimenting with moves/counters) */}
          {isExploring && (
            <div className="studio-variation-bar" aria-label="What-If variation explorer">
              <div className="studio-variation-pills">
                {variationMoves.map((vm, i) => (
                  <span key={`${vm.from}-${vm.to}-${i}`} className="opening-step-pill done">
                    {vm.color === 'w' && <em className="opening-step-num">{vm.moveNumber}.</em>}
                    <img
                      className="opening-step-piece"
                      src={getPieceAssetPath(vm.color, vm.piece, preferences.pieceSet)}
                      alt=""
                      draggable={false}
                    />
                    <b>{vm.san}</b>
                  </span>
                ))}
              </div>
              <div className="studio-variation-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={!playableCounter || varAnalyzing}
                  onClick={handlePlayBestCounter}
                  title="Play the engine's best counter-move on the board"
                >
                  Play Counter
                </button>
                <button
                  type="button"
                  className="soft"
                  onClick={() => {
                    setVariationMoves((prev) => prev.slice(0, -1));
                    setSelectedSquare(null);
                  }}
                  title="Undo last exploratory move"
                  aria-label="Undo variation move"
                >
                  <Undo2 />
                </button>
                <button
                  type="button"
                  className="soft"
                  onClick={clearVariation}
                  title="Return to the actual match line"
                >
                  <RotateCcw />
                  Back
                </button>
              </div>
            </div>
          )}

          {/* Move Quality Tally Strip */}
          {hasQualityTally && !isExploring && (
            <div className="studio-tally-strip" aria-label="Move quality summary">
              {qualityCounts.brilliant > 0 && (
                <span className="studio-tally-item">
                  <i className="tally-dot brilliant">!!</i> {qualityCounts.brilliant}
                </span>
              )}
              <span className="studio-tally-item">
                <i className="tally-dot best">★</i> {qualityCounts.best} Best
              </span>
              <span className="studio-tally-item">
                <i className="tally-dot great">!</i> {qualityCounts.great} Great
              </span>
              <span className="studio-tally-item">
                <i className="tally-dot blunder">??</i> {qualityCounts.blunder} Blunder
              </span>
            </div>
          )}

          {/* Scrollable Zebra Move Ledger */}
          <div className="studio-moves-well">
            <MoveHistory
              moves={match.moves}
              grades={fairPlayLock ? {} : mergedGrades}
              pieceSet={preferences.pieceSet}
              reviewPly={ply === match.moves.length ? null : ply}
              onSelectPly={(p) => jumpTo(p === null ? match.moves.length : p)}
              columns={{ white: match.whiteName, black: match.blackName }}
            />
          </div>

          {/* Playback Controls with Auto-Play */}
          <div className="studio-playback-bar" role="group" aria-label="Replay playback controls">
            <button
              type="button"
              className="soft"
              disabled={ply <= 0 && !isExploring}
              onClick={() => jumpTo(0)}
              title="Start (Home)"
              aria-label="Jump to start"
            >
              <SkipBack />
            </button>
            <button
              type="button"
              className="soft"
              disabled={ply <= 0 && !isExploring}
              onClick={() => {
                if (isExploring) {
                  setVariationMoves((prev) => prev.slice(0, -1));
                  setSelectedSquare(null);
                } else {
                  jumpTo(ply - 1);
                }
              }}
              title="Previous move (Left arrow)"
              aria-label="Previous move"
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              className={autoPlay ? 'danger studio-play-btn' : 'primary studio-play-btn'}
              onClick={() => {
                if (isExploring) {
                  clearVariation();
                  return;
                }
                if (!autoPlay && ply >= match.moves.length) setPly(0);
                setAutoPlay((p) => !p);
              }}
              title={isExploring ? 'Return to match line' : 'Auto-Play replay (Space)'}
            >
              {isExploring ? (
                <>
                  <RotateCcw /> Back to Game
                </>
              ) : autoPlay ? (
                <>
                  <Pause /> Pause
                </>
              ) : (
                <>
                  <Play /> Play
                </>
              )}
            </button>
            <button
              type="button"
              className="soft"
              disabled={isExploring || ply >= match.moves.length}
              onClick={() => jumpTo(ply + 1)}
              title="Next move (Right arrow)"
              aria-label="Next move"
            >
              <ChevronRight />
            </button>
            <button
              type="button"
              className="soft"
              disabled={isExploring || ply >= match.moves.length}
              onClick={() => jumpTo(match.moves.length)}
              title="End (End)"
              aria-label="Jump to end"
            >
              <SkipForward />
            </button>
          </div>

          {/* Utility Row: Best Hint Arrow, Key Move, Flip, Copy PGN, Copy FEN */}
          <div className="studio-util-bar">
            {canExplore && (
              <button
                type="button"
                className={'soft' + (showBestArrow ? ' studio-hint-on' : '')}
                aria-pressed={showBestArrow}
                onClick={() => setShowBestArrow((v) => !v)}
                title="Show emerald best-move arrow for the current position"
              >
                <Lightbulb /> Best
              </button>
            )}
            {!fairPlayLock && summary && (
              <button
                type="button"
                className="soft studio-key-btn"
                onClick={() => {
                  const next = findNextKeyMoment(match.moves.length, summary.swingTags, ply);
                  if (next !== null) jumpTo(next);
                }}
                title="Jump to next blunder, inaccuracy, or brilliant move"
              >
                <FastForward /> Key
              </button>
            )}
            <button
              type="button"
              className="soft"
              onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
              title="Flip board"
            >
              <RotateCw /> Flip
            </button>
            <button
              type="button"
              className="soft"
              onClick={() =>
                void copyText(
                  buildPgn({
                    white: match.whiteName,
                    black: match.blackName,
                    moves: match.moves,
                    result: match.result,
                    opening: match.opening,
                    eco: match.eco,
                    date: new Date(match.finishedAt),
                  }),
                  'pgn',
                )
              }
            >
              {copied === 'pgn' ? <Check /> : <Copy />}
              {copied === 'pgn' ? 'Copied' : 'PGN'}
            </button>
            <button
              type="button"
              className="soft"
              onClick={() => void copyText(snapshot.fen, 'fen')}
            >
              {copied === 'fen' ? <Check /> : <Copy />}
              {copied === 'fen' ? 'Copied' : 'FEN'}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
