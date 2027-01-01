import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  applyStarDrillMove,
  findCheckmateAttacker,
  findKingSquare,
  getStarDrillLegalTargets,
  solvesLearnTacticStep,
  type LearnExercise,
  type LearnLesson,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
  type UserPreferences,
} from '@arcade-chess/shared';
import {
  ArrowRight,
  Check,
  Heart,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { cn } from '../../lib/cn';
import { soundEngine } from '../../lib/sfx';
import { KingTutorOnBoard, type TutorBubbleTone } from '../arena/KingTutorOnBoard';
import { ChessBoard, type CheckmateFxState } from '../board/ChessBoard';
import { DiamondIcon } from '../hud/ArcadeIcons';
import { ChunkyButton, PillBadge } from '../ui';

interface LearnLessonViewProps {
  lesson: LearnLesson;
  alreadyCompleted: boolean;
  preferences: UserPreferences;
  onComplete: (result: {
    lessonId: string;
    flawless: boolean;
    xpEarned: number;
    diamondsEarned: number;
  }) => void;
  onExit: () => void;
}

const MAX_HEARTS = 3;

function renderCoachText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={idx} className="font-extrabold text-cobalt">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

function buildInitialStarState(ex: Extract<LearnExercise, { kind: 'stars' }>) {
  const pieces = new Map<Square, BoardPieceCell>(
    ex.pieces.map((p) => [p.square, { color: p.color, type: p.type }]),
  );
  const stars = new Set<Square>(ex.stars);
  return { pieces, stars };
}

export function LearnLessonView({
  lesson,
  alreadyCompleted,
  preferences,
  onComplete,
  onExit,
}: LearnLessonViewProps) {
  const [exIdx, setExIdx] = useState(0);
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [confirmExit, setConfirmExit] = useState(false);
  const [lessonFinished, setLessonFinished] = useState(false);
  const [earnedSummary, setEarnedSummary] = useState<{
    xp: number;
    diamonds: number;
    flawless: boolean;
  } | null>(null);

  const exercise = lesson.exercises[exIdx];
  const reducedMotion =
    preferences.reducedFx ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Per-exercise state
  const [status, setStatus] = useState<'playing' | 'wrong' | 'solved'>('playing');
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [showHint, setShowHint] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<LastMoveInfo | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const [simonPose, setSimonPose] = useState<'portrait' | 'idle' | 'laugh' | 'check' | 'thinking'>('idle');
  const [poseTick, setPoseTick] = useState(0);
  const plyCounterRef = useRef(0);

  // Star-drill board state
  const [starPieces, setStarPieces] = useState<Map<Square, BoardPieceCell>>(() =>
    exercise.kind === 'stars' ? buildInitialStarState(exercise).pieces : new Map(),
  );
  const [remainingStars, setRemainingStars] = useState<Set<Square>>(() =>
    exercise.kind === 'stars' ? buildInitialStarState(exercise).stars : new Set(),
  );
  const [starMovesMade, setStarMovesMade] = useState(0);

  // Tactic-drill chess.js state
  const [chess, setChess] = useState<Chess>(() =>
    exercise.kind === 'tactic' ? new Chess(exercise.fen) : new Chess(),
  );
  const [tacticStep, setTacticStep] = useState(0);
  const replyTimerRef = useRef<number | null>(null);

  const triggerSimonPose = useCallback(
    (pose: 'portrait' | 'idle' | 'laugh' | 'check' | 'thinking') => {
      setSimonPose(pose);
      setPoseTick((n) => n + 1);
    },
    [],
  );

  const resetExercise = useCallback(
    (targetEx: LearnExercise) => {
      if (replyTimerRef.current) {
        window.clearTimeout(replyTimerRef.current);
        replyTimerRef.current = null;
      }
      setStatus('playing');
      setFeedbackText('');
      setShowHint(false);
      setSelectedSquare(null);
      setLastMove(null);
      setCheckmateFx(null);
      triggerSimonPose('idle');
      if (targetEx.kind === 'stars') {
        const init = buildInitialStarState(targetEx);
        setStarPieces(init.pieces);
        setRemainingStars(init.stars);
        setStarMovesMade(0);
      } else {
        setChess(new Chess(targetEx.fen));
        setTacticStep(0);
      }
    },
    [triggerSimonPose],
  );

  useEffect(() => {
    resetExercise(lesson.exercises[exIdx]);
  }, [exIdx, lesson.exercises, resetExercise]);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
    };
  }, []);

  // Derive board pieces for ChessBoard
  const boardPieces = useMemo(() => {
    if (exercise.kind === 'stars') return starPieces;
    const map = new Map<Square, BoardPieceCell>();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell) {
          map.set(cell.square as Square, {
            color: cell.color as PieceColor,
            type: cell.type as PieceType,
          });
        }
      }
    }
    return map;
  }, [exercise.kind, starPieces, chess]);

  // Derive legal targets for selected square
  const legalTargets = useMemo(() => {
    const map = new Map<Square, LegalTargetInfo>();
    if (!selectedSquare || status === 'solved') return map;
    if (exercise.kind === 'stars') {
      const targets = getStarDrillLegalTargets(starPieces, selectedSquare, exercise.orientation);
      for (const sq of targets) {
        const occ = starPieces.get(sq);
        map.set(sq, {
          to: sq,
          isCapture: Boolean(occ && occ.color !== exercise.orientation),
          isPromotion: false,
        });
      }
      return map;
    }
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    for (const m of moves) {
      map.set(m.to as Square, {
        to: m.to as Square,
        isCapture: Boolean(m.captured),
        isPromotion: Boolean(m.promotion),
      });
    }
    return map;
  }, [selectedSquare, status, exercise, starPieces, chess]);

  // Guide arrow (Move 1 scaffolding OR active Hint)
  const hintArrow = useMemo((): { from: Square; to: Square } | null => {
    if (status === 'solved') return null;
    if (exercise.kind === 'stars') {
      if (starMovesMade === 0 && exercise.guideFirstMove) {
        return exercise.guideFirstMove;
      }
      if (showHint) {
        const nextUci = exercise.solution[Math.min(starMovesMade, exercise.solution.length - 1)];
        if (nextUci) {
          const from = nextUci.slice(0, 2) as Square;
          const to = nextUci.slice(2, 4) as Square;
          if (starPieces.has(from) && getStarDrillLegalTargets(starPieces, from, exercise.orientation).includes(to)) {
            return { from, to };
          }
        }
        // Fallback: point from any player piece that can directly reach a remaining star
        for (const [sq, p] of starPieces.entries()) {
          if (p.color !== exercise.orientation) continue;
          const legals = getStarDrillLegalTargets(starPieces, sq, exercise.orientation);
          const starHit = legals.find((t) => remainingStars.has(t));
          if (starHit) return { from: sq, to: starHit };
        }
      }
      return null;
    }

    if (tacticStep === 0 && exercise.guideFirstMove) {
      return exercise.guideFirstMove;
    }
    if (showHint) {
      const expected = exercise.line[tacticStep];
      if (expected && expected.length >= 4) {
        return {
          from: expected.slice(0, 2) as Square,
          to: expected.slice(2, 4) as Square,
        };
      }
    }
    return null;
  }, [status, exercise, starMovesMade, showHint, starPieces, remainingStars, tacticStep]);

  const checkedKingSquare = useMemo(() => {
    if (exercise.kind !== 'tactic' || !chess.inCheck()) return null;
    return findKingSquare(chess, chess.turn() as PieceColor);
  }, [exercise.kind, chess]);

  const handleSelectSquare = useCallback(
    (sq: Square) => {
      if (status === 'solved') return;
      if (status === 'wrong') {
        setStatus('playing');
        setFeedbackText('');
      }
      if (selectedSquare === sq) {
        setSelectedSquare(null);
        return;
      }
      const cell = boardPieces.get(sq);
      if (cell && cell.color === exercise.orientation) {
        setSelectedSquare(sq);
      } else {
        setSelectedSquare(null);
      }
    },
    [boardPieces, exercise.orientation, selectedSquare, status],
  );

  const handleAttemptMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece): boolean => {
      if (status === 'solved') return false;

      // 1. Star-Collection Drill
      if (exercise.kind === 'stars') {
        const applied = applyStarDrillMove(
          starPieces,
          remainingStars,
          from,
          to,
          exercise.orientation,
          promotion ?? 'q',
        );
        if (!applied) return false;

        plyCounterRef.current += 1;
        setStarPieces(applied.nextPieces);
        setRemainingStars(applied.nextStars);
        setStarMovesMade((n) => n + 1);
        setSelectedSquare(null);
        setStatus('playing');
        setFeedbackText('');
        setLastMove({
          from,
          to,
          piece: applied.movedPiece,
          color: exercise.orientation,
          captured: applied.captured,
          ply: plyCounterRef.current,
        });

        if (applied.nextStars.size === 0) {
          soundEngine.playBrilliant(preferences.soundEnabled);
          setStatus('solved');
          setFeedbackText(exercise.successLine);
          triggerSimonPose('laugh');
        } else if (applied.collectedStar) {
          soundEngine.playCapture(preferences.soundEnabled);
          triggerSimonPose('idle');
        } else {
          soundEngine.playMove(preferences.soundEnabled);
        }
        return true;
      }

      // 2. Tactical / Rule Chess.js Drill
      const next = new Chess(chess.fen());
      const verboseMoves = next.moves({ square: from, verbose: true });
      const matching = verboseMoves.find((m) => m.to === to);
      if (!matching) return false;

      const resolvedPromo: PromotionPiece | undefined = matching.promotion
        ? promotion ?? 'q'
        : undefined;
      const uci = `${from}${to}${resolvedPromo ?? ''}`;

      if (!solvesLearnTacticStep(exercise, tacticStep, chess, uci)) {
        soundEngine.playBlunder(preferences.soundEnabled);
        setShakeKey((k) => k + 1);
        setSelectedSquare(null);
        setHearts((h) => Math.max(0, h - 1));
        setStatus('wrong');
        setFeedbackText(exercise.wrongHint);
        triggerSimonPose('check');
        return false;
      }

      const moved = next.move({ from, to, promotion: resolvedPromo });
      if (!moved) return false;

      plyCounterRef.current += 1;
      setChess(next);
      setSelectedSquare(null);
      setShowHint(false);
      setStatus('playing');
      setFeedbackText('');
      setLastMove({
        from: moved.from as Square,
        to: moved.to as Square,
        piece: moved.piece as PieceType,
        color: moved.color as PieceColor,
        captured: moved.captured as PieceType | undefined,
        promotion: moved.promotion as PromotionPiece | undefined,
        isCastle: moved.flags.includes('k')
          ? 'kingside'
          : moved.flags.includes('q')
            ? 'queenside'
            : undefined,
        isEnPassant: moved.flags.includes('e'),
        ply: plyCounterRef.current,
      });

      const nextStep = tacticStep + 1;

      if (next.isCheckmate()) {
        soundEngine.playCheckmate(preferences.soundEnabled);
        const loser: PieceColor = next.turn() as PieceColor;
        const winner: PieceColor = loser === 'w' ? 'b' : 'w';
        const loserKingSquare = findKingSquare(next, loser);
        if (loserKingSquare) {
          const attacker = findCheckmateAttacker(next, winner, loserKingSquare, {
            to: moved.to as Square,
            piece: (moved.promotion ?? moved.piece) as PieceType,
          });
          setCheckmateFx({
            attackerSquare: attacker?.square ?? (moved.to as Square),
            attackerPiece: attacker?.piece ?? ((moved.promotion ?? moved.piece) as PieceType),
            loserKingSquare,
            winner,
            finisherActive: !reducedMotion,
          });
        }
        setStatus('solved');
        setFeedbackText(exercise.successLine);
        triggerSimonPose('laugh');
        return true;
      }

      if (nextStep >= exercise.line.length) {
        soundEngine.playBrilliant(preferences.soundEnabled);
        setStatus('solved');
        setFeedbackText(exercise.successLine);
        triggerSimonPose('laugh');
        return true;
      }

      // Play sound and trigger scripted opponent reply
      if (moved.captured) soundEngine.playCapture(preferences.soundEnabled);
      else soundEngine.playMove(preferences.soundEnabled);

      setTacticStep(nextStep);
      const replyUci = exercise.line[nextStep];
      if (replyUci) {
        replyTimerRef.current = window.setTimeout(() => {
          const afterReply = new Chess(next.fen());
          const rMove = afterReply.move({
            from: replyUci.slice(0, 2) as Square,
            to: replyUci.slice(2, 4) as Square,
            promotion: replyUci[4] as PromotionPiece | undefined,
          });
          if (!rMove) return;
          plyCounterRef.current += 1;
          setChess(afterReply);
          setTacticStep(nextStep + 1);
          setLastMove({
            from: rMove.from as Square,
            to: rMove.to as Square,
            piece: rMove.piece as PieceType,
            color: rMove.color as PieceColor,
            captured: rMove.captured as PieceType | undefined,
            ply: plyCounterRef.current,
          });
          if (rMove.captured) soundEngine.playCapture(preferences.soundEnabled);
          else soundEngine.playMove(preferences.soundEnabled);
        }, 420);
      }
      return true;
    },
    [
      chess,
      exercise,
      preferences.soundEnabled,
      reducedMotion,
      remainingStars,
      starPieces,
      status,
      tacticStep,
      triggerSimonPose,
    ],
  );

  const handleContinue = () => {
    if (exIdx + 1 < lesson.exercises.length) {
      setExIdx((i) => i + 1);
      return;
    }
    const flawless = hearts === MAX_HEARTS;
    const baseXp = alreadyCompleted ? Math.round(lesson.xpReward * 0.25) : lesson.xpReward;
    const xpEarned = baseXp + (flawless && !alreadyCompleted ? 15 : 0);
    const diamondsEarned = alreadyCompleted ? 0 : lesson.diamondReward;
    setEarnedSummary({ xp: xpEarned, diamonds: diamondsEarned, flawless });
    setLessonFinished(true);
    soundEngine.playDiamondReward(preferences.soundEnabled);
    onComplete({
      lessonId: lesson.id,
      flawless,
      xpEarned,
      diamondsEarned,
    });
  };

  const progressPct = lessonFinished
    ? 100
    : Math.round(((exIdx + (status === 'solved' ? 1 : 0)) / lesson.exercises.length) * 100);

  const collectedStars =
    exercise.kind === 'stars' ? exercise.stars.length - remainingStars.size : 0;

  const tutorBubble = useMemo(() => {
    if (status === 'solved') {
      return {
        tone: 'mint' as TutorBubbleTone,
        badge: 'Cleared!',
        message: exercise.successLine,
        key: `solved-${exIdx}`,
      };
    }
    if (status === 'wrong') {
      return {
        tone: 'crimson' as TutorBubbleTone,
        badge: 'Try Again',
        message: feedbackText || exercise.wrongHint,
        key: `wrong-${exIdx}-${poseTick}`,
      };
    }
    if (showHint) {
      return {
        tone: 'amber' as TutorBubbleTone,
        badge: 'Hint',
        message:
          exercise.kind === 'stars'
            ? 'Follow the highlighted arrow to sweep up the next star!'
            : 'Follow the highlighted arrow — that square unlocks the tactic!',
        key: `hint-${exIdx}-${starMovesMade}-${tacticStep}`,
      };
    }
    if (exercise.kind === 'stars' && collectedStars > 0) {
      return {
        tone: 'amber' as TutorBubbleTone,
        badge: 'Nice Grab!',
        message:
          remainingStars.size === 1
            ? 'Almost there — sweep up the final star to clear this drill!'
            : `Clean slide! ${remainingStars.size} stars left to collect.`,
        key: `star-${exIdx}-${collectedStars}`,
      };
    }
    return {
      tone: 'cobalt' as TutorBubbleTone,
      badge: exercise.badge,
      message: renderCoachText(exercise.coachLine),
      key: `intro-${exIdx}`,
    };
  }, [
    status,
    exercise,
    exIdx,
    feedbackText,
    poseTick,
    showHint,
    starMovesMade,
    tacticStep,
    collectedStars,
    remainingStars.size,
  ]);

  // Celebration Screen on Lesson Completion
  if (lessonFinished && earnedSummary) {
    return (
      <div className="fixed inset-0 z-[65] grid place-items-center bg-ivory p-4">
        <div className="w-full max-w-[460px] rounded-[24px] border-2 border-sand bg-surface p-6 text-center shadow-lip-lg">
          <div className="mx-auto mb-3 grid size-28 place-items-center rounded-full border-2 border-amber bg-amber-tint">
            <img
              src={reducedMotion ? '/king/portrait.webp' : '/king/laugh.webp'}
              alt="King Simon celebrating"
              className="h-24 w-24 object-contain"
              draggable={false}
            />
          </div>
          <PillBadge tone="mint" className="mx-auto mb-2 gap-1.5">
            <Trophy className="size-3.5" />
            Lesson Complete
          </PillBadge>
          <h2 className="m-0 font-display text-2xl font-bold text-ink">{lesson.title}</h2>
          <p className="mt-1.5 text-sm font-semibold text-muted">
            {earnedSummary.flawless
              ? 'Flawless run! King Simon tips his crown to you.'
              : 'Solid fundamentals! Every drill makes your board vision sharper.'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border-2 border-amber bg-amber-tint p-3">
              <div className="font-mono text-xs font-extrabold uppercase text-amber-ink">XP Earned</div>
              <div className="mt-1 font-display text-2xl text-ink">+{earnedSummary.xp} XP</div>
              {earnedSummary.flawless && !alreadyCompleted && (
                <div className="mt-0.5 font-mono text-[10.5px] font-extrabold text-amber-ink">
                  Includes +15 Flawless!
                </div>
              )}
            </div>
            <div className="rounded-2xl border-2 border-cobalt bg-cobalt-tint p-3">
              <div className="font-mono text-xs font-extrabold uppercase text-cobalt-lip">
                Diamonds
              </div>
              <div className="mt-1 inline-flex items-center justify-center gap-1.5 font-display text-2xl text-ink">
                <DiamondIcon value={earnedSummary.diamonds} />
                +{earnedSummary.diamonds}
              </div>
              {alreadyCompleted && (
                <div className="mt-0.5 font-mono text-[10.5px] font-extrabold text-muted">
                  Practice replay
                </div>
              )}
            </div>
          </div>

          <ChunkyButton
            variant="mint"
            size="lg"
            className="mt-6 w-full"
            onClick={onExit}
          >
            Continue Path
            <ArrowRight className="size-4" />
          </ChunkyButton>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-ivory text-ink">
      {/* Focused Distraction-Free Top Bar */}
      <header className="mx-auto flex w-full max-w-[780px] items-center gap-3 px-4 pt-3.5 pb-2">
        <button
          type="button"
          onClick={() => (exIdx > 0 || status === 'solved' || starMovesMade > 0 ? setConfirmExit(true) : onExit())}
          aria-label="Exit lesson"
          className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-sand bg-surface text-muted shadow-lip-sm transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-5" />
        </button>

        <div className="flex-1">
          <div
            role="progressbar"
            aria-label="Lesson progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
            className="h-4 w-full overflow-hidden rounded-full border-2 border-sand bg-surface-2"
          >
            <div
              className="h-full rounded-full bg-mint transition-[width] duration-300 ease-out"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </div>
        </div>

        <div
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border-2 border-sand bg-surface px-2.5 py-1.5 font-mono text-xs font-extrabold shadow-lip-sm"
          title="Keep all 3 hearts for a +15 XP Flawless Bonus!"
        >
          {Array.from({ length: MAX_HEARTS }).map((_, idx) => (
            <Heart
              key={idx}
              className={cn(
                'size-4 transition-transform',
                idx < hearts ? 'fill-crimson text-crimson' : 'text-sand',
              )}
            />
          ))}
        </div>
      </header>

      {/* Main Centered Lesson Stage — King Simon anchored directly to back rim of 3D Board */}
      <main className="mx-auto flex min-h-0 w-full max-w-[660px] flex-1 flex-col items-center justify-center px-4 pb-2.5">
        {/* Compact Drill Title Strip */}
        <div className="mb-1 flex w-full max-w-[520px] items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <PillBadge tone="cobalt" className="shrink-0 gap-1">
              <Sparkles className="size-3" />
              {lesson.shortTitle}
            </PillBadge>
            <h1 className="m-0 truncate font-display text-lg leading-tight text-ink sm:text-xl">
              {exercise.title}
            </h1>
          </div>
          <span className="shrink-0 font-mono text-xs font-extrabold text-muted">
            {exIdx + 1}/{lesson.exercises.length}
          </span>
        </div>

        {/* 3D POV Interactive Chessboard with King Simon Perched on Opposite Rim */}
        <div className="w-full max-w-[min(510px,54dvh)]" data-king-tutor="">
          <ChessBoard
            boardPieces={boardPieces}
            turn={exercise.kind === 'stars' ? exercise.orientation : (chess.turn() as PieceColor)}
            orientation={exercise.orientation}
            pieceSet={preferences.pieceSet}
            boardTheme={preferences.boardTheme}
            trailFx={preferences.trailFx}
            selectedSquare={selectedSquare}
            legalTargets={legalTargets}
            lastMove={lastMove}
            hintArrow={hintArrow}
            starSquares={exercise.kind === 'stars' ? remainingStars : undefined}
            checkedKingSquare={checkedKingSquare}
            checkmateFx={checkmateFx}
            soundEnabled={preferences.soundEnabled}
            onCheckmateImpact={() => setShakeKey((k) => k + 1)}
            onFinishCheckmate={() =>
              setCheckmateFx((prev) => (prev ? { ...prev, finisherActive: false } : null))
            }
            pendingPromotion={null}
            activePopup={null}
            shakeKey={shakeKey}
            pov3d
            topEdgeSlot={
              <KingTutorOnBoard
                pose={simonPose}
                poseKey={poseTick}
                reduced={reducedMotion}
                badge={tutorBubble.badge}
                tone={tutorBubble.tone}
                headline="King Simon"
                message={tutorBubble.message}
                messageKey={tutorBubble.key}
                footer={
                  exercise.kind === 'stars' ? (
                    <div className="flex w-full items-center justify-between gap-2">
                      <div
                        className="inline-flex items-center gap-1"
                        aria-label={`${collectedStars} of ${exercise.stars.length} stars collected`}
                      >
                        {exercise.stars.map((sq, idx) => {
                          const got = idx < collectedStars;
                          return (
                            <Star
                              key={sq}
                              className={cn(
                                'size-3.5 transition-transform duration-200',
                                got
                                  ? 'scale-110 fill-amber text-amber-lip'
                                  : 'fill-surface-2 text-sand-lip',
                              )}
                            />
                          );
                        })}
                      </div>
                      <span className="font-mono text-[10.5px] font-extrabold text-amber-ink tabular-nums">
                        {collectedStars} / {exercise.stars.length} Stars
                      </span>
                    </div>
                  ) : undefined
                }
              />
            }
            reducedFx={preferences.reducedFx}
            disabled={status === 'solved'}
            allowedColors={[exercise.orientation]}
            onSelectSquare={handleSelectSquare}
            onAttemptMove={handleAttemptMove}
            onConfirmPromotion={() => {}}
            onCancelPromotion={() => {}}
            onClearSelection={() => setSelectedSquare(null)}
          />
        </div>
      </main>

      {/* Bottom Control Bar / Slide-Up Feedback Banner */}
      <footer
        className={cn(
          'w-full border-t-2 px-4 py-3 transition-colors duration-200',
          status === 'solved'
            ? 'border-mint bg-mint-tint'
            : status === 'wrong'
              ? 'border-crimson bg-crimson-tint'
              : 'border-sand bg-surface',
        )}
      >
        <div className="mx-auto flex w-full max-w-[780px] flex-wrap items-center justify-between gap-3">
          {status === 'solved' ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-mint-lip bg-mint text-white shadow-lip-mint-sm">
                  <Check className="size-5 stroke-[3]" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-lg leading-tight text-mint-lip">Great move!</div>
                  <p className="m-0 text-xs font-bold text-ink sm:text-sm">{feedbackText}</p>
                </div>
              </div>
              <ChunkyButton variant="mint" size="md" onClick={handleContinue}>
                {exIdx + 1 < lesson.exercises.length ? 'Continue' : 'Finish Lesson'}
                <ArrowRight className="size-4" />
              </ChunkyButton>
            </>
          ) : status === 'wrong' ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-crimson-lip bg-crimson text-white shadow-lip-sm">
                  <X className="size-5 stroke-[3]" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-base leading-tight text-crimson-lip">
                    Not quite — try again!
                  </div>
                  <p className="m-0 text-xs font-bold text-ink sm:text-sm">{feedbackText}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ChunkyButton
                  variant="tangerine"
                  size="sm"
                  onClick={() => {
                    setShowHint(true);
                    setStatus('playing');
                    triggerSimonPose('thinking');
                  }}
                >
                  <Lightbulb className="size-4" />
                  Hint
                </ChunkyButton>
                <ChunkyButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setStatus('playing');
                    setFeedbackText('');
                  }}
                >
                  Try Again
                </ChunkyButton>
              </div>
            </>
          ) : (
            <>
              <ChunkyButton
                variant="secondary"
                size="sm"
                onClick={() => resetExercise(exercise)}
              >
                <RotateCcw className="size-4" />
                Reset
              </ChunkyButton>
              <ChunkyButton
                variant="tangerine"
                size="sm"
                onClick={() => {
                  setShowHint(true);
                  triggerSimonPose('thinking');
                }}
              >
                <Lightbulb className="size-4" />
                {showHint ? 'Hint Shown' : 'Hint'}
              </ChunkyButton>
            </>
          )}
        </div>
      </footer>

      {/* Quit-Session Confirmation Modal */}
      {confirmExit && (
        <div
          className="fixed inset-0 z-[75] grid place-items-center bg-ink/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Leave lesson confirmation"
        >
          <div className="w-full max-w-[380px] rounded-[22px] border-2 border-sand bg-surface p-5 text-center shadow-lip-lg">
            <img
              src="/king/portrait.webp"
              alt=""
              className="mx-auto mb-2 h-16 w-16 object-contain"
              draggable={false}
            />
            <h2 className="m-0 font-display text-xl text-ink">Wait — don’t go yet!</h2>
            <p className="mt-1.5 text-sm font-semibold text-muted">
              You’ll lose your progress in <b>{lesson.title}</b> if you leave now.
            </p>
            <div className="mt-5 grid gap-2.5">
              <ChunkyButton variant="primary" size="md" className="w-full" onClick={() => setConfirmExit(false)}>
                Keep Learning
              </ChunkyButton>
              <ChunkyButton variant="secondary" size="sm" className="w-full" onClick={onExit}>
                End Session
              </ChunkyButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
