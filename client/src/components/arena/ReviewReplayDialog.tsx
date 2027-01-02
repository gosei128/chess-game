import type { SecondShot } from '../../lib/secondShot';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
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
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';
import { EvalBar } from './EvalBar';
import { EvalGraph } from './EvalGraph';
import { KingTutorOnBoard, type TutorBubbleTone } from './KingTutorOnBoard';
import type { KingClip } from '../../lib/kingReactions';
import { cn } from '../../lib/cn';
import { buildSimonHighlights, solvesHighlight, type Highlight } from '../../lib/simonReview';
import { getSimonReviewDisplay, SimonReview } from './SimonReview';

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
  const ply = moment ? moment.ply - (retry ? 1 : 0) : coaching ? match.moves.length : replayPly;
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

  // Escape key exits the dedicated Game Review page cleanly
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [onClose]);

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
    const acc =
      !fairPlayLock && summary ? (isWhite ? summary.whiteAccuracy : summary.blackAccuracy) : null;
    const isWinner = match.result?.winner === color;
    const captured = capturedAtPly[color];
    const enemyColor: PieceColor = isWhite ? 'b' : 'w';
    return (
      <div
        className={cn(
          'flex items-center justify-between gap-2.5 rounded-xl border-2 px-3 py-2',
          isWinner ? 'border-mint bg-mint-tint' : 'border-sand bg-surface-2',
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-2">
          <i className={'disc ' + color} />
          <strong className="truncate font-sans text-sm font-extrabold text-ink" title={playerName}>
            {playerName}
          </strong>
          {isWinner && (
            <Crown className="size-4 shrink-0 text-amber-ink" aria-label="Winner" />
          )}
          {captured.length > 0 && (
            <span
              className="inline-flex items-center gap-0.5"
              aria-label={`Captured ${captured.length} pieces`}
            >
              {captured.slice(0, 10).map((type, idx) => (
                <img
                  key={`${type}-${idx}`}
                  className="size-[18px] object-contain"
                  src={getPieceAssetPath(enemyColor, type, preferences.pieceSet)}
                  alt={PIECE_DISPLAY_NAMES[type]}
                  draggable={false}
                />
              ))}
            </span>
          )}
        </span>
        {!fairPlayLock && (
          <span
            className={cn(
              'shrink-0 rounded-lg border px-2 py-0.5 font-mono text-xs leading-tight font-extrabold',
              isWhite
                ? 'border-sand bg-surface text-ink'
                : 'border-ink bg-ink text-white',
            )}
          >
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
  const simonDisplay = coaching
    ? getSimonReviewDisplay({
        moments,
        index,
        retry,
        solved,
        revealed,
        attempted: activeVarMove?.san,
        reduced: preferences.reducedFx,
      })
    : null;

  const fullReplaySimon = useMemo((): {
    pose: KingClip | 'portrait';
    tone: TutorBubbleTone;
    badge: string;
    headline: string;
    meta: string;
    message: string;
    poseKey: string;
  } => {
    const isMate = Boolean(activeVarMove?.isCheckmate || activeMove?.isCheckmate);
    const pose: KingClip | 'portrait' = isMate
      ? 'mate'
      : isExploring
        ? 'thinking'
        : activeTag === 'brilliant'
          ? 'streak'
          : activeTag === 'blunder'
            ? 'pawn'
            : activeTag === 'inaccuracy'
              ? 'thinking'
              : activeTag === 'great'
                ? 'laugh'
                : ply === 0
                  ? 'idle'
                  : 'portrait';

    const tone: TutorBubbleTone = isMate
      ? 'mint'
      : coachVerdict.tone === 'blunder'
        ? 'crimson'
        : coachVerdict.tone === 'inaccuracy'
          ? 'amber'
          : coachVerdict.tone === 'brilliant'
            ? 'cobalt'
            : coachVerdict.tone === 'best'
              ? 'mint'
              : 'neutral';

    const cleanBadge = coachVerdict.badge.replace(/^[^A-Za-z0-9#!?★]+\s*/u, '').trim() || 'REVIEW';
    const meta = !fairPlayLock
      ? `${formatEvalLabel(activeEval)} · ${ply}/${match.moves.length}`
      : `${ply}/${match.moves.length}`;

    return {
      pose,
      tone,
      badge: cleanBadge,
      headline: coachVerdict.headline,
      meta,
      message: coachVerdict.detail,
      poseKey: isExploring
        ? `var-${variationMoves.length}-${activeVarMove?.san ?? ''}`
        : `ply-${ply}-${activeTag ?? 'n'}-${showBestArrow ? 1 : 0}`,
    };
  }, [
    activeEval,
    activeMove?.isCheckmate,
    activeTag,
    activeVarMove?.isCheckmate,
    activeVarMove?.san,
    coachVerdict.badge,
    coachVerdict.detail,
    coachVerdict.headline,
    coachVerdict.tone,
    fairPlayLock,
    isExploring,
    match.moves.length,
    ply,
    showBestArrow,
    variationMoves.length,
  ]);

  const boardTopSlot = (() => {
    if (coaching) {
      if (!moments || !simonDisplay) return null;
      return (
        <KingTutorOnBoard
          pose={simonDisplay.pose}
          poseKey={`${index}-${retry ? 1 : 0}-${activeVarMove?.san ?? ''}-${solved ? 1 : 0}-${revealed ? 1 : 0}`}
          reduced={preferences.reducedFx}
          badge={simonDisplay.badge}
          tone={simonDisplay.toneMeta?.pillTone ?? 'cobalt'}
          headline={simonDisplay.heading}
          meta={simonDisplay.meta}
          message={simonDisplay.message}
        />
      );
    }
    if (secondShot) {
      const secondShotSolved = snapshot.isCheckmate;
      return (
        <KingTutorOnBoard
          pose={secondShotSolved ? 'mate' : isExploring ? 'pawn' : 'thinking'}
          poseKey={`ss-${secondShotSolved ? 1 : 0}-${revealed ? 1 : 0}-${activeVarMove?.san ?? ''}`}
          reduced={preferences.reducedFx}
          badge={
            revealed
              ? 'FINISH'
              : secondShotSolved
                ? 'CHECKMATE!'
                : isExploring
                  ? 'NOT MATE'
                  : 'MATE IN 1'
          }
          tone={secondShotSolved ? 'mint' : isExploring ? 'crimson' : 'amber'}
          headline={
            revealed
              ? 'The winning finish'
              : secondShotSolved
                ? 'Checkmate!'
                : isExploring
                  ? 'Simon can escape'
                  : 'Find mate in one'
          }
          meta={`Move ${secondShot.shot.moveNumber}`}
          message={
            secondShotSolved
              ? `You played ${secondShot.shot.original} in the game — ${activeVarMove?.san} finishes immediately!`
              : isExploring
                ? `${activeVarMove?.san} doesn’t give mate. Try another move!`
                : 'One move ends the game right now. Spot the checkmate!'
          }
        />
      );
    }
    return (
      <KingTutorOnBoard
        pose={fullReplaySimon.pose}
        poseKey={fullReplaySimon.poseKey}
        reduced={preferences.reducedFx}
        badge={fullReplaySimon.badge}
        tone={fullReplaySimon.tone}
        headline={fullReplaySimon.headline}
        meta={fullReplaySimon.meta}
        message={fullReplaySimon.message}
      />
    );
  })();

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
      pov3d
      topEdgeSlot={boardTopSlot}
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
      disabled={
        (coaching && (!retry || isExploring)) ||
        Boolean(secondShot && isExploring) ||
        !canExplore ||
        snapshot.isCheckmate ||
        snapshot.isDraw
      }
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

  const pageHeader = (
    <header className="sticky top-0 z-20 border-b-2 border-sand bg-surface/95 backdrop-blur-xs">
      <div className="mx-auto flex w-full max-w-[1220px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <ChunkyButton variant="secondary" size="sm" onClick={onClose}>
            <ArrowLeft className="size-4" />
            {secondShot ? 'Back to result' : 'Back'}
          </ChunkyButton>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="m-0 truncate font-display text-lg leading-tight font-normal text-ink sm:text-xl">
                {secondShot
                  ? 'Second Shot'
                  : `${match.whiteName} vs ${match.blackName}`}
              </h1>
              {!fairPlayLock && !secondShot && engineLabel === 'SF19' && (
                <PillBadge tone="amber" title="Analyzed with Stockfish 19 WASM">
                  SF 19
                </PillBadge>
              )}
              {!coaching && !secondShot && canExplore && (
                <PillBadge
                  tone={isExploring ? 'mint' : 'cobalt'}
                  className="gap-1"
                  title="Click or drag any piece on the board to test alternate moves & counters"
                >
                  <FlaskConical className="size-3" />
                  {isExploring ? 'Exploring' : 'Explore On'}
                </PillBadge>
              )}
            </div>
            {!secondShot &&
              (match.opening ? (
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] font-bold text-muted">
                  <span className="rounded bg-surface-2 px-1.5 py-0.5 text-ink">
                    {match.eco ?? 'ECO'}
                  </span>
                  <span className="truncate">{match.opening}</span>
                </div>
              ) : (
                <div className="mt-0.5 font-mono text-[11px] font-bold text-muted">
                  {title} · {Math.ceil(match.moves.length / 2)} moves ·{' '}
                  {match.result?.reason ?? 'In progress'}
                </div>
              ))}
          </div>
        </div>

        {canCoach && (
          <div
            className="inline-flex items-center gap-1.5 rounded-2xl border-2 border-sand bg-surface-2 p-1"
            role="tablist"
            aria-label="Game review mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={coaching}
              onClick={() => {
                visit(0);
                setGuided(true);
              }}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 font-sans text-xs font-extrabold uppercase transition-colors',
                coaching
                  ? 'border-cobalt bg-cobalt text-white shadow-lip-cobalt-sm'
                  : 'border-transparent bg-transparent text-muted hover:text-ink',
              )}
            >
              <Crown className="size-3.5" />
              Simon’s Review
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!coaching}
              onClick={() => {
                jumpTo(moment?.ply ?? replayPly);
                setGuided(false);
                setMoments(null);
                setRetry(false);
              }}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-2 px-3 py-1.5 font-sans text-xs font-extrabold uppercase transition-colors',
                !coaching
                  ? 'border-cobalt bg-cobalt text-white shadow-lip-cobalt-sm'
                  : 'border-transparent bg-transparent text-muted hover:text-ink',
              )}
            >
              <Play className="size-3.5" />
              Full Replay
            </button>
          </div>
        )}
      </div>
    </header>
  );

  let pageBody;

  if (coaching) {
    pageBody = (
      <SimonReview
        board={board}
        moments={moments}
        index={index}
        retry={retry}
        solved={solved}
        attempted={activeVarMove?.san}
        revealed={revealed}
        reduced={preferences.reducedFx}
        moves={match.moves}
        grades={fairPlayLock ? {} : mergedGrades}
        pieceSet={preferences.pieceSet}
        currentPly={ply}
        columns={{ white: match.whiteName, black: match.blackName }}
        onSelectPly={(targetPly) => {
          const hitIdx = moments?.findIndex((m) => m.ply === targetPly) ?? -1;
          if (hitIdx >= 0) {
            visit(hitIdx);
          } else {
            jumpTo(targetPly);
            setGuided(false);
            setMoments(null);
            setRetry(false);
          }
        }}
        visit={visit}
        onBoardReview={onBoardReview}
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
  } else if (secondShot) {
    const { shot, rematch } = secondShot;
    const secondShotSolved = snapshot.isCheckmate;
    const finish = shot.finish;
    pageBody = (
      <div className="mx-auto flex w-full max-w-[1060px] flex-1 items-center justify-center px-4 py-6 sm:px-6">
        <div className="grid w-full grid-cols-1 items-center gap-7 lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)]">
          <div className="mx-auto w-full max-w-[min(520px,54dvh)]" data-king-tutor="">
            {board}
          </div>
          <IvoryCard className="grid gap-4 p-6">
            <PillBadge tone="mint" className="w-max">
              Move {shot.moveNumber} · {orientation === 'w' ? 'White' : 'Black'} to play
            </PillBadge>
            <div role="status" className="grid gap-1.5">
              <h2 className="m-0 font-display text-2xl font-normal text-ink">
                {revealed
                  ? 'The finish'
                  : secondShotSolved
                    ? 'Checkmate!'
                    : isExploring
                      ? 'Simon can escape'
                      : 'Find mate in one'}
              </h2>
              {secondShotSolved ? (
                <p className="m-0 text-sm leading-relaxed font-semibold text-muted">
                  You played <b className="font-mono text-mint-ink">{shot.original}</b> in the
                  game. {revealed ? 'One winning move is ' : 'You found '}
                  <b className="font-mono text-mint-ink">{activeVarMove?.san}</b>.
                </p>
              ) : isExploring ? (
                <p className="m-0 text-sm leading-relaxed font-semibold text-muted">
                  {activeVarMove?.san} doesn’t give mate. Try a different move.
                </p>
              ) : (
                <p className="m-0 text-sm leading-relaxed font-semibold text-muted">
                  One move ends the game. Can you find it?
                </p>
              )}
            </div>
            <div className="grid gap-2.5">
              {secondShotSolved ? (
                <ChunkyButton variant="primary" size="lg" className="w-full" onClick={rematch}>
                  <RotateCw className="size-4" />
                  Rematch
                </ChunkyButton>
              ) : (
                <>
                  {isExploring && (
                    <ChunkyButton
                      variant="primary"
                      size="md"
                      className="w-full"
                      onClick={clearVariation}
                    >
                      <RotateCcw className="size-4" />
                      Try again
                    </ChunkyButton>
                  )}
                  <ChunkyButton
                    variant="tangerine"
                    size="md"
                    className="w-full"
                    onClick={() =>
                      applyExploreMove(finish.from, finish.to, finish.promotion, true)
                    }
                  >
                    <Lightbulb className="size-4" />
                    Show finish
                  </ChunkyButton>
                </>
              )}
              <ChunkyButton variant="secondary" size="md" className="w-full" onClick={onClose}>
                Back to result
              </ChunkyButton>
            </div>
            <small className="font-mono text-xs font-bold text-muted">
              Practice only · Your result and rewards stay the same.
            </small>
          </IvoryCard>
        </div>
      </div>
    );
  } else {
    pageBody = (
      <div className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col justify-center px-4 py-4 sm:px-6">
        <div className="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-[minmax(380px,560px)_minmax(340px,1fr)]">
          {/* Left Column: Player Strips + Eval Bar + Perched King Simon + Interactive 3D POV Explore Chessboard */}
          <div className="grid content-center gap-2">
            {renderPlayerStrip(topColor)}
            <div
              className={cn(
                'flex items-stretch box-border',
                !fairPlayLock ? 'pr-1.5 pl-[44px] sm:pl-[56px]' : 'pr-2.5',
              )}
            >
              <div
                className="mx-auto min-w-0 flex-1 max-w-[min(510px,50dvh)]"
                data-king-tutor=""
              >
                {board}
              </div>
            </div>
            {renderPlayerStrip(bottomColor)}
          </div>

          {/* Right Column: Eval Graph, Coach Callout, Explore Strip, Crisp Zebra Moves, Playback & Export */}
          <IvoryCard className="flex max-h-[min(680px,calc(100dvh-110px))] min-h-0 flex-col gap-2.5 p-4 sm:p-5">
            {!fairPlayLock &&
              (evals.length > 1 ? (
                <EvalGraph
                  evals={evals}
                  swingTags={summary?.swingTags}
                  activePly={ply}
                  onSelectPly={jumpTo}
                />
              ) : (
                <div className="grid h-10 place-items-center rounded-xl border-2 border-sand bg-surface-2 font-mono text-xs font-bold text-muted">
                  Analyzing match in Web Worker…
                </div>
              ))}

            {/* Move Coach Callout with Piece Visual & Counter Action */}
            <div
              className={cn(
                'flex items-center gap-2.5 rounded-xl border-2 px-3 py-2.5',
                coachVerdict.tone === 'blunder'
                  ? 'border-crimson bg-crimson-tint'
                  : coachVerdict.tone === 'brilliant'
                    ? 'border-mint bg-mint-tint'
                    : coachVerdict.tone === 'inaccuracy'
                      ? 'border-amber bg-amber-tint'
                      : 'border-sand bg-surface-2',
              )}
              role="status"
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-lg border border-sand bg-surface"
                aria-hidden="true"
              >
                <img
                  className="size-7 object-contain"
                  src={getPieceAssetPath(coachPieceColor, coachPieceType, preferences.pieceSet)}
                  alt=""
                  draggable={false}
                />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none font-extrabold uppercase',
                      coachVerdict.tone === 'blunder'
                        ? 'bg-crimson text-white'
                        : coachVerdict.tone === 'brilliant'
                          ? 'bg-cobalt text-white'
                          : coachVerdict.tone === 'inaccuracy'
                            ? 'bg-amber text-[#2B1400]'
                            : coachVerdict.tone === 'best'
                              ? 'bg-mint text-white'
                              : 'bg-surface text-muted',
                    )}
                  >
                    {coachVerdict.badge}
                  </span>
                  <strong
                    className="truncate font-sans text-xs font-extrabold text-ink sm:text-[13px]"
                    title={coachVerdict.headline}
                  >
                    {coachVerdict.headline}
                  </strong>
                </div>
                <small className="inline-flex min-w-0 items-center gap-1 text-xs font-semibold text-muted">
                  {bestMoveHint && bestMovePiece ? (
                    <>
                      <img
                        className="size-4 shrink-0 object-contain"
                        src={getPieceAssetPath(
                          bestMovePiece.color,
                          bestMovePiece.type,
                          preferences.pieceSet,
                        )}
                        alt=""
                        draggable={false}
                      />
                      <span className="truncate">{coachVerdict.detail}</span>
                    </>
                  ) : activeVarMove?.captured || activeMove?.captured ? (
                    <>
                      <span>Captures</span>
                      <img
                        className="size-4 shrink-0 object-contain"
                        src={getPieceAssetPath(
                          coachPieceColor === 'w' ? 'b' : 'w',
                          (activeVarMove?.captured ?? activeMove?.captured)!,
                          preferences.pieceSet,
                        )}
                        alt=""
                        draggable={false}
                      />
                      <span className="truncate">
                        {PIECE_DISPLAY_NAMES[(activeVarMove?.captured ?? activeMove?.captured)!]} ·{' '}
                        {coachVerdict.detail}
                      </span>
                    </>
                  ) : (
                    <span className="truncate">{coachVerdict.detail}</span>
                  )}
                </small>
              </div>
              {canExplore && !isExploring && snapshot.isCheckmate && ply > 0 ? (
                <ChunkyButton
                  variant="primary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    jumpTo(Math.max(0, ply - 1));
                    setShowBestArrow(true);
                  }}
                  title="Step 1 move back before checkmate and test defensive counters"
                >
                  <FlaskConical className="size-3.5" />
                  Try Counter
                </ChunkyButton>
              ) : !fairPlayLock ? (
                <span className="shrink-0 rounded-lg border-2 border-sand bg-surface px-2 py-1 font-mono text-xs leading-none font-extrabold text-ink">
                  {formatEvalLabel(activeEval)}
                </span>
              ) : null}
            </div>

            {/* Active What-If Variation Bar (when experimenting with moves/counters) */}
            {isExploring && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-cobalt/60 bg-cobalt-tint/40 px-2.5 py-2"
                aria-label="What-If variation explorer"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                  {variationMoves.map((vm, i) => (
                    <span
                      key={`${vm.from}-${vm.to}-${i}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-mint bg-mint-tint px-1.5 py-0.5 font-mono text-[11px] leading-none font-bold text-mint-ink"
                    >
                      {vm.color === 'w' && (
                        <em className="not-italic opacity-70">{vm.moveNumber}.</em>
                      )}
                      <img
                        className="size-3.5 shrink-0 object-contain"
                        src={getPieceAssetPath(vm.color, vm.piece, preferences.pieceSet)}
                        alt=""
                        draggable={false}
                      />
                      <b>{vm.san}</b>
                    </span>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <ChunkyButton
                    variant="primary"
                    size="sm"
                    disabled={!playableCounter || varAnalyzing}
                    onClick={handlePlayBestCounter}
                    title="Play the engine's best counter-move on the board"
                  >
                    Play Counter
                  </ChunkyButton>
                  <ChunkyButton
                    variant="secondary"
                    size="sm"
                    className="w-9 px-0"
                    onClick={() => {
                      setVariationMoves((prev) => prev.slice(0, -1));
                      setSelectedSquare(null);
                    }}
                    title="Undo last exploratory move"
                    aria-label="Undo variation move"
                  >
                    <Undo2 className="size-3.5" />
                  </ChunkyButton>
                  <ChunkyButton
                    variant="secondary"
                    size="sm"
                    onClick={clearVariation}
                    title="Return to the actual match line"
                  >
                    <RotateCcw className="size-3.5" />
                    Back
                  </ChunkyButton>
                </div>
              </div>
            )}

            {/* Move Quality Tally Strip */}
            {hasQualityTally && !isExploring && (
              <div
                className="flex flex-wrap items-center justify-around gap-2 rounded-xl border-2 border-sand bg-surface-2 px-3 py-1.5 font-mono text-xs font-extrabold text-ink"
                aria-label="Move quality summary"
              >
                {qualityCounts.brilliant > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <i className="inline-grid size-5 place-items-center rounded-full bg-[#13C4B8] text-[10px] font-extrabold text-white not-italic">
                      !!
                    </i>
                    {qualityCounts.brilliant}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <i className="inline-grid size-5 place-items-center rounded-full bg-mint text-[10px] font-extrabold text-white not-italic">
                    ★
                  </i>
                  {qualityCounts.best} Best
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <i className="inline-grid size-5 place-items-center rounded-full bg-cobalt text-[10px] font-extrabold text-white not-italic">
                    !
                  </i>
                  {qualityCounts.great} Great
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <i className="inline-grid size-5 place-items-center rounded-full bg-crimson text-[10px] font-extrabold text-white not-italic">
                    ??
                  </i>
                  {qualityCounts.blunder} Blunder
                </span>
              </div>
            )}

            {/* Scrollable Zebra Move Ledger */}
            <div className="flex min-h-[160px] flex-1 flex-col overflow-hidden rounded-xl border-2 border-sand bg-surface-2 [&_.notation-wrap]:h-full [&_.notation-wrap]:min-h-0 [&_.notation-wrap]:gap-0">
              <MoveHistory
                moves={match.moves}
                grades={fairPlayLock ? {} : mergedGrades}
                pieceSet={preferences.pieceSet}
                reviewPly={ply === match.moves.length ? null : ply}
                onSelectPly={(p) => jumpTo(p === null ? match.moves.length : p)}
                columns={{ white: match.whiteName, black: match.blackName }}
                hideScrubBar
              />
            </div>

            {/* Playback Controls with Auto-Play */}
            <div
              className="grid grid-cols-[44px_44px_1fr_44px_44px] gap-2"
              role="group"
              aria-label="Replay playback controls"
            >
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="px-0"
                disabled={ply <= 0 && !isExploring}
                onClick={() => jumpTo(0)}
                title="Start (Home)"
                aria-label="Jump to start"
              >
                <SkipBack className="size-4" />
              </ChunkyButton>
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="px-0"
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
                <ChevronLeft className="size-4" />
              </ChunkyButton>
              <ChunkyButton
                variant={autoPlay ? 'danger' : 'primary'}
                size="sm"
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
                    <RotateCcw className="size-4" /> Back to Game
                  </>
                ) : autoPlay ? (
                  <>
                    <Pause className="size-4" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="size-4" /> Play
                  </>
                )}
              </ChunkyButton>
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="px-0"
                disabled={isExploring || ply >= match.moves.length}
                onClick={() => jumpTo(ply + 1)}
                title="Next move (Right arrow)"
                aria-label="Next move"
              >
                <ChevronRight className="size-4" />
              </ChunkyButton>
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="px-0"
                disabled={isExploring || ply >= match.moves.length}
                onClick={() => jumpTo(match.moves.length)}
                title="End (End)"
                aria-label="Jump to end"
              >
                <SkipForward className="size-4" />
              </ChunkyButton>
            </div>

            {/* Utility Row: Best Hint Arrow, Key Move, Flip, Copy PGN, Copy FEN */}
            <div className="flex flex-wrap items-center gap-1.5">
              {canExplore && (
                <ChunkyButton
                  variant={showBestArrow ? 'mint' : 'secondary'}
                  size="sm"
                  className="flex-1"
                  aria-pressed={showBestArrow}
                  onClick={() => setShowBestArrow((v) => !v)}
                  title="Show emerald best-move arrow for the current position"
                >
                  <Lightbulb className="size-3.5" /> Best
                </ChunkyButton>
              )}
              {!fairPlayLock && summary && (
                <ChunkyButton
                  variant="secondary"
                  size="sm"
                  className="flex-1 !border-amber !text-amber-ink"
                  onClick={() => {
                    const next = findNextKeyMoment(match.moves.length, summary.swingTags, ply);
                    if (next !== null) jumpTo(next);
                  }}
                  title="Jump to next blunder, inaccuracy, or brilliant move"
                >
                  <FastForward className="size-3.5" /> Key
                </ChunkyButton>
              )}
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                title="Flip board"
              >
                <RotateCw className="size-3.5" /> Flip
              </ChunkyButton>
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="flex-1"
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
                {copied === 'pgn' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied === 'pgn' ? 'Copied' : 'PGN'}
              </ChunkyButton>
              <ChunkyButton
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => void copyText(snapshot.fen, 'fen')}
              >
                {copied === 'fen' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied === 'fen' ? 'Copied' : 'FEN'}
              </ChunkyButton>
            </div>
          </IvoryCard>
        </div>
      </div>
    );
  }

  const page = (
    <main
      className="fixed inset-0 z-[75] flex flex-col overflow-y-auto bg-ivory text-ink"
      aria-label={`${title} · ${match.whiteName} vs ${match.blackName}`}
    >
      {pageHeader}
      {pageBody}
    </main>
  );

  return typeof document !== 'undefined' ? createPortal(page, document.body) : page;
}

export const GameReviewPage = ReviewReplayDialog;
