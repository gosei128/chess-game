import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  findCheckmateAttacker,
  findKingSquare,
  solvesPuzzleStep,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
  type TacticalPuzzle,
  type UserPreferences,
} from '@arcade-chess/shared';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Heart,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { cn } from '../../lib/cn';
import {
  createIntroVerdict,
  getPuzzleElo,
  judgeCorrectPuzzleMove,
  judgeWrongPuzzleMove,
  type TutorVerdict,
} from '../../lib/puzzleJudge';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard, type CheckmateFxState } from '../board/ChessBoard';
import { KingTutorOnBoard } from '../arena/KingTutorOnBoard';
import { DiamondIcon } from '../hud/ArcadeIcons';
import { ChunkyButton, PillBadge } from '../ui';

interface PuzzleSolverViewProps {
  puzzle: TacticalPuzzle;
  challengeNumber: number;
  totalChallenges: number;
  isDaily: boolean;
  alreadySolved: boolean;
  accountId: string | null;
  preferences: UserPreferences;
  onSolved: (puzzleId: string, moves: string[]) => void;
  onNext: () => void;
  onPrev: () => void;
  onBack: () => void;
  canPrev?: boolean;
  canNext?: boolean;
  nextLabel?: string;
}

const MAX_PERFECT_HEARTS = 3;

export function PuzzleSolverView({
  puzzle,
  challengeNumber,
  totalChallenges,
  isDaily,
  alreadySolved,
  accountId,
  preferences,
  onSolved,
  onNext,
  onPrev,
  onBack,
  canPrev = true,
  canNext = true,
  nextLabel = 'Next Challenge',
}: PuzzleSolverViewProps) {
  const chessRef = useRef<Chess>(new Chess(puzzle.fen));
  const replyTimerRef = useRef<number | null>(null);

  const [version, setVersion] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<LastMoveInfo | null>(null);
  const [verdict, setVerdict] = useState<TutorVerdict>(() => createIntroVerdict(puzzle));
  const [poseTick, setPoseTick] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const [solvedNow, setSolvedNow] = useState(false);

  const reducedMotion =
    preferences.reducedFx ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const resetPuzzle = useCallback((target: TacticalPuzzle) => {
    if (replyTimerRef.current) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    chessRef.current = new Chess(target.fen);
    setStepIdx(0);
    setSelectedSquare(null);
    setLastMove(null);
    setVerdict(createIntroVerdict(target));
    setPoseTick((n) => n + 1);
    setMistakes(0);
    setHintLevel(0);
    setCheckmateFx(null);
    setSolvedNow(false);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    resetPuzzle(puzzle);
    return () => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
    };
  }, [puzzle, resetPuzzle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const chess = chessRef.current;
  const elo = getPuzzleElo(puzzle);
  const heartsLeft = Math.max(0, MAX_PERFECT_HEARTS - mistakes);
  const waitingForReply = !solvedNow && stepIdx % 2 === 1;

  const boardPieces = useMemo(() => {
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
  }, [chess, version]);

  const legalTargets = useMemo(() => {
    const map = new Map<Square, LegalTargetInfo>();
    if (!selectedSquare || solvedNow || waitingForReply) return map;
    for (const m of chess.moves({ square: selectedSquare, verbose: true })) {
      const to = m.to as Square;
      if (!map.has(to)) {
        map.set(to, {
          to,
          isCapture: Boolean(m.captured),
          isPromotion: Boolean(m.promotion),
        });
      }
    }
    return map;
  }, [chess, selectedSquare, solvedNow, waitingForReply, version]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    return findKingSquare(chess, chess.turn() as PieceColor);
  }, [chess, version]);

  const expectedUci = puzzle.line[stepIdx] ?? '';
  const hintArrow = useMemo(() => {
    if (solvedNow || waitingForReply || hintLevel < 2 || expectedUci.length < 4) return null;
    return {
      from: expectedUci.slice(0, 2) as Square,
      to: expectedUci.slice(2, 4) as Square,
    };
  }, [expectedUci, hintLevel, solvedNow, waitingForReply]);

  const handleSelectSquare = useCallback(
    (sq: Square) => {
      if (solvedNow || waitingForReply) return;
      if (selectedSquare === sq) {
        setSelectedSquare(null);
        return;
      }
      const cell = boardPieces.get(sq);
      if (cell && cell.color === puzzle.orientation) {
        setSelectedSquare(sq);
      } else {
        setSelectedSquare(null);
      }
    },
    [boardPieces, puzzle.orientation, selectedSquare, solvedNow, waitingForReply],
  );

  const handleAttemptMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece): boolean => {
      if (solvedNow || waitingForReply) return false;
      const curFen = chessRef.current.fen();
      const legal = chessRef.current
        .moves({ square: from, verbose: true })
        .find((m) => m.to === to);
      if (!legal) return false;

      const resolvedPromo: PromotionPiece | undefined = legal.promotion
        ? promotion ?? (expectedUci[4] as PromotionPiece | undefined) ?? 'q'
        : undefined;
      const uci = `${from}${to}${resolvedPromo ?? ''}`;

      if (!solvesPuzzleStep(puzzle, stepIdx, chessRef.current, uci)) {
        const wrongVerdict = judgeWrongPuzzleMove(
          curFen,
          puzzle,
          stepIdx,
          from,
          to,
          resolvedPromo,
        );
        soundEngine.playBlunder(preferences.soundEnabled);
        setShakeKey((k) => k + 1);
        setSelectedSquare(null);
        setMistakes((m) => m + 1);
        setVerdict(wrongVerdict);
        setPoseTick((n) => n + 1);
        return false;
      }

      const applied = chessRef.current.move({
        from,
        to,
        promotion: resolvedPromo,
      });
      if (!applied) return false;

      const nextStep = stepIdx + 1;
      const isFinalStep = nextStep >= puzzle.line.length;
      const goodVerdict = judgeCorrectPuzzleMove(
        chessRef.current.fen(),
        applied.san,
        applied.piece as PieceType,
        applied.to as Square,
        puzzle,
        isFinalStep,
      );

      setSelectedSquare(null);
      setHintLevel(0);
      setVerdict(goodVerdict);
      setPoseTick((n) => n + 1);
      setLastMove({
        from: applied.from as Square,
        to: applied.to as Square,
        piece: applied.piece as PieceType,
        color: applied.color as PieceColor,
        captured: applied.captured as PieceType | undefined,
        promotion: applied.promotion as PromotionPiece | undefined,
        ply: nextStep,
      });
      setVersion((v) => v + 1);

      if (isFinalStep) {
        setSolvedNow(true);
        if (chessRef.current.isCheckmate()) {
          const loserKing = findKingSquare(
            chessRef.current,
            chessRef.current.turn() as PieceColor,
          );
          if (loserKing) {
            const attacker = findCheckmateAttacker(
              chessRef.current,
              applied.color as PieceColor,
              loserKing,
              {
                to: applied.to as Square,
                piece: applied.piece as PieceType,
                promotion: applied.promotion as PromotionPiece | undefined,
                isCastle: applied.flags.includes('k')
                  ? 'kingside'
                  : applied.flags.includes('q')
                    ? 'queenside'
                    : null,
              },
            );
            if (reducedMotion) {
              soundEngine.playCheckmate(preferences.soundEnabled);
            }
            setCheckmateFx({
              loserKingSquare: loserKing,
              winner: applied.color as PieceColor,
              attackerSquare: attacker.square,
              attackerPiece: attacker.piece,
              finisherActive: !reducedMotion,
            });
          } else {
            soundEngine.playCheckmate(preferences.soundEnabled);
          }
        } else {
          soundEngine.playBrilliant(preferences.soundEnabled);
        }

        const line = chessRef.current.history({ verbose: true }).map((m) => m.lan);
        onSolved(puzzle.id, line);
        return true;
      }

      if (goodVerdict.boardGrade === 'brilliant') {
        soundEngine.playBrilliant(preferences.soundEnabled);
      } else if (applied.captured) {
        soundEngine.playCapture(preferences.soundEnabled);
      } else {
        soundEngine.playMove(preferences.soundEnabled);
      }

      setStepIdx(nextStep);
      const replyUci = puzzle.line[nextStep];
      if (replyUci) {
        replyTimerRef.current = window.setTimeout(() => {
          const rep = chessRef.current.move({
            from: replyUci.slice(0, 2) as Square,
            to: replyUci.slice(2, 4) as Square,
            promotion: replyUci[4] as PromotionPiece | undefined,
          });
          if (!rep) return;
          if (rep.captured) soundEngine.playCapture(preferences.soundEnabled);
          else soundEngine.playMove(preferences.soundEnabled);
          setLastMove({
            from: rep.from as Square,
            to: rep.to as Square,
            piece: rep.piece as PieceType,
            color: rep.color as PieceColor,
            captured: rep.captured as PieceType | undefined,
            ply: nextStep + 1,
          });
          setStepIdx(nextStep + 1);
          setVersion((v) => v + 1);
        }, 440);
      }
      return true;
    },
    [
      expectedUci,
      onSolved,
      preferences.soundEnabled,
      puzzle,
      reducedMotion,
      solvedNow,
      stepIdx,
      waitingForReply,
    ],
  );

  const handleRequestHint = () => {
    if (solvedNow || waitingForReply || expectedUci.length < 4) return;
    const targetFrom = expectedUci.slice(0, 2) as Square;
    if (hintLevel === 0) {
      setHintLevel(1);
      setSelectedSquare(targetFrom);
      setVerdict({
        kind: 'intro',
        badge: 'TUTOR HINT',
        headline: `Focus on ${targetFrom.toUpperCase()}`,
        explanation: `Your piece on ${targetFrom.toUpperCase()} holds the winning tactic. Click Hint again if you want me to draw the exact move!`,
        pose: 'thinking',
      });
      setPoseTick((n) => n + 1);
    } else {
      setHintLevel(2);
      setSelectedSquare(targetFrom);
      setVerdict({
        kind: 'intro',
        badge: 'SOLUTION ARROW',
        headline: `Play ${targetFrom.toUpperCase()} → ${expectedUci.slice(2, 4).toUpperCase()}`,
        explanation: 'Follow the emerald arrow on the board to execute the tactic!',
        pose: 'thinking',
      });
      setPoseTick((n) => n + 1);
    }
  };

  const badgeTone =
    verdict.kind === 'solved'
      ? 'mint'
      : verdict.kind === 'wrong'
        ? 'crimson'
        : verdict.kind === 'step-good'
          ? 'cobalt'
          : 'amber';

  const totalPlayerMoves = Math.ceil(puzzle.line.length / 2);
  const completedPlayerMoves = solvedNow ? totalPlayerMoves : Math.floor(stepIdx / 2);

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-ivory text-ink">
      {/* Focused Distraction-Free Top Bar */}
      <header className="mx-auto flex w-full max-w-[820px] flex-wrap items-center justify-between gap-2.5 px-4 pt-3.5 pb-2">
        <ChunkyButton variant="secondary" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" />
          Back to Challenges
        </ChunkyButton>

        <div className="flex flex-wrap items-center gap-2">
          {isDaily && <PillBadge tone="amber">★ Daily</PillBadge>}
          <span className="font-display text-base text-ink sm:text-lg">
            #{String(challengeNumber).padStart(2, '0')} · {puzzle.title}
          </span>
          <PillBadge tone="cobalt">{elo} ELO</PillBadge>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center gap-1 rounded-xl border-2 border-sand bg-surface px-2.5 py-1.5 shadow-lip-sm"
            title="Solve with zero mistakes for a Perfect Solve!"
          >
            {Array.from({ length: MAX_PERFECT_HEARTS }).map((_, idx) => (
              <Heart
                key={idx}
                className={cn(
                  'size-4 transition-transform',
                  idx < heartsLeft ? 'fill-crimson text-crimson' : 'text-sand',
                )}
              />
            ))}
          </div>
          {!alreadySolved && accountId && !solvedNow ? (
            <div className="hidden items-center gap-1.5 rounded-xl border-2 border-amber bg-amber-tint px-2.5 py-1 font-mono text-xs font-extrabold text-amber-ink sm:inline-flex">
              <span>+{puzzle.xpReward} XP</span>
              <span>·</span>
              <span className="inline-flex items-center gap-0.5 text-cobalt-lip">
                <DiamondIcon value={puzzle.diamondReward} />+{puzzle.diamondReward}
              </span>
            </div>
          ) : (
            <PillBadge tone="mint" className="hidden sm:inline-flex">
              {solvedNow || alreadySolved ? 'Solved' : 'Practice'}
            </PillBadge>
          )}
        </div>
      </header>

      {/* Main Centered Focused Theater Stage — King Simon perched on opposite board rim */}
      <main className="mx-auto flex min-h-0 w-full max-w-[660px] flex-1 flex-col items-center justify-center px-4 pb-2.5">
        <div className="w-full max-w-[min(520px,55dvh)]" data-king-tutor="">
          <ChessBoard
            boardPieces={boardPieces}
            turn={chess.turn() as PieceColor}
            orientation={puzzle.orientation}
            pieceSet={preferences.pieceSet}
            boardTheme={preferences.boardTheme}
            trailFx={preferences.trailFx}
            selectedSquare={selectedSquare}
            legalTargets={legalTargets}
            lastMove={lastMove}
            hintArrow={hintArrow}
            grade={verdict.boardGrade}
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
                pose={verdict.pose}
                poseKey={poseTick}
                reduced={reducedMotion}
                badge={verdict.badge}
                tone={badgeTone}
                headline={verdict.headline}
                meta={`Step ${Math.min(completedPlayerMoves + (solvedNow ? 0 : 1), totalPlayerMoves)}/${totalPlayerMoves}`}
                message={verdict.explanation}
              />
            }
            reducedFx={preferences.reducedFx}
            disabled={solvedNow || waitingForReply}
            allowedColors={[puzzle.orientation]}
            onSelectSquare={handleSelectSquare}
            onAttemptMove={handleAttemptMove}
            onConfirmPromotion={() => {}}
            onCancelPromotion={() => {}}
            onClearSelection={() => setSelectedSquare(null)}
          />
        </div>
      </main>

      {/* Slide-Up Bottom Verdict & Controls Bar */}
      <footer
        className={cn(
          'w-full border-t-2 px-4 py-3 transition-colors duration-200',
          solvedNow
            ? 'border-mint bg-mint-tint'
            : verdict.kind === 'wrong'
              ? 'border-crimson bg-crimson-tint'
              : verdict.kind === 'step-good'
                ? 'border-cobalt bg-cobalt-tint'
                : 'border-sand bg-surface',
        )}
      >
        <div className="mx-auto flex w-full max-w-[820px] flex-wrap items-center justify-between gap-3">
          {solvedNow ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-mint-lip bg-mint text-white shadow-lip-mint-sm">
                  <Check className="size-5 stroke-[3]" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg leading-tight text-mint-lip">
                      {verdict.headline}
                    </span>
                    {mistakes === 0 && (
                      <PillBadge tone="amber" className="gap-1">
                        <Star className="size-3 fill-current" />
                        Perfect Solve
                      </PillBadge>
                    )}
                  </div>
                  <p className="m-0 text-xs font-bold text-ink sm:text-sm">
                    {!alreadySolved && accountId
                      ? `Earned +${puzzle.xpReward} XP & +${puzzle.diamondReward} Diamonds!`
                      : 'Challenge cleared! Ready for the next tactic?'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ChunkyButton variant="secondary" size="sm" onClick={() => resetPuzzle(puzzle)}>
                  <RotateCcw className="size-4" />
                  Replay
                </ChunkyButton>
                <ChunkyButton variant="mint" size="md" onClick={onNext}>
                  {nextLabel}
                  <ArrowRight className="size-4" />
                </ChunkyButton>
              </div>
            </>
          ) : verdict.kind === 'wrong' ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-crimson-lip bg-crimson text-white shadow-lip-sm">
                  <X className="size-5 stroke-[3]" />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-base leading-tight text-crimson-lip">
                    {verdict.badge} · {verdict.headline}
                  </div>
                  <p className="m-0 text-xs font-bold text-ink sm:text-sm">
                    Try another move or ask King Simon for a hint.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ChunkyButton variant="tangerine" size="sm" onClick={handleRequestHint}>
                  {hintLevel >= 1 ? <Eye className="size-4" /> : <Lightbulb className="size-4" />}
                  {hintLevel >= 1 ? 'Show Arrow' : 'Hint'}
                </ChunkyButton>
                <ChunkyButton variant="secondary" size="sm" onClick={() => resetPuzzle(puzzle)}>
                  <RotateCcw className="size-4" />
                  Retry
                </ChunkyButton>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <ChunkyButton variant="secondary" size="sm" onClick={() => resetPuzzle(puzzle)}>
                  <RotateCcw className="size-4" />
                  Retry
                </ChunkyButton>
                <div className="hidden items-center gap-1 font-mono text-xs font-extrabold text-muted sm:inline-flex">
                  <button
                    type="button"
                    disabled={!canPrev}
                    onClick={onPrev}
                    className="cursor-pointer rounded-lg border-2 border-sand bg-surface-2 px-2 py-1 text-ink hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Previous challenge"
                  >
                    ‹ Prev
                  </button>
                  <span className="px-1">
                    {challengeNumber}/{totalChallenges}
                  </span>
                  <button
                    type="button"
                    disabled={!canNext}
                    onClick={onNext}
                    title={canNext ? 'Next challenge' : 'Solve this challenge to unlock the next one'}
                    className="cursor-pointer rounded-lg border-2 border-sand bg-surface-2 px-2 py-1 text-ink hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Next challenge"
                  >
                    Next ›
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {verdict.kind === 'step-good' && (
                  <PillBadge tone="cobalt" className="gap-1">
                    <Sparkles className="size-3" />
                    {verdict.badge}
                  </PillBadge>
                )}
                <ChunkyButton variant="tangerine" size="sm" onClick={handleRequestHint}>
                  {hintLevel >= 1 ? <Eye className="size-4" /> : <Lightbulb className="size-4" />}
                  {hintLevel >= 1 ? 'Show Arrow' : 'Hint'}
                </ChunkyButton>
              </div>
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
