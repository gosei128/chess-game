import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  findCheckmateAttacker,
  findKingSquare,
  getDailyPuzzleInfo,
  getPieceAssetPath,
  type PieceColor,
  type PieceType,
  type Square,
  type UserPreferences,
} from '@arcade-chess/shared';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Lightbulb,
  Lock,
  Play,
  RotateCcw,
  Star,
  Swords,
} from 'lucide-react';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { PIECE_DISPLAY_NAMES } from '../../lib/boardArrows';
import { cn } from '../../lib/cn';
import {
  OPENING_LESSONS,
  loadMasteredOpenings,
  saveMasteredOpenings,
  type OpeningLesson,
} from '../../lib/openingLessons';
import type { ProgressionState } from '../../lib/progression';
import { getPuzzleElo, getPuzzleTeaser } from '../../lib/puzzleJudge';
import { ALL_PUZZLES, type TacticalPuzzle } from '../../lib/puzzles';
import { soundEngine } from '../../lib/sfx';
import type { SimonTutorPose } from '../../lib/kingReactions';
import { KingTutorOnBoard, type TutorBubbleTone } from '../arena/KingTutorOnBoard';
import { ChessBoard, type CheckmateFxState } from '../board/ChessBoard';
import { DiamondIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';
import { ChunkyButton, IvoryCard, PillBadge } from '../ui';
import { PuzzleSolverView } from './PuzzleSolverView';

interface PuzzlePageProps {
  accountId: string | null;
  rushBest?: number;
  preferences: UserPreferences;
  progression: ProgressionState;
  onPuzzleSolved: (puzzleId: string, moves: string[], rush?: { id: string; step: number }) => void;
  onRushScore?: (score: number) => void;
  trapMastery?: Record<string, number>;
  equippedOpeningId?: string | null;
  onEquipOpening?: (id: string | null) => void;
  onTryOpeningInNormalPlay?: (id: string) => void;
  onOpenLearn?: () => void;
  initialMode?: PuzzleMode;
}

type PuzzleMode = 'practice' | 'openings';
const OPENING_FILTERS = ['All', 'Traps', 'Gambits', 'White', 'Black'] as const;
type OpeningFilter = (typeof OPENING_FILTERS)[number];
type DrillMode = 'guided' | 'drill';

const OPENINGS_PER_PAGE = 4;
const VAULT_PAGE_SIZE = 20;
const VAULT_STAGE_LABELS = [
  'Stage 1 · Foundations',
  'Stage 2 · Tactician',
  'Stage 3 · Strategist',
  'Stage 4 · Grandmaster',
] as const;

function shortOpenGoalTag(puzzle: TacticalPuzzle): string {
  const g = puzzle.goal;
  if (!g) return puzzle.theme.split(' ')[0] ?? '';
  if (g.kind === 'checkmate') return `${g.maxMoves}M · MATE`;
  if (g.kind === 'promote') return `${g.maxMoves}M · PROMO`;
  const pieceCode: Record<'q' | 'r' | 'b' | 'n', string> = {
    q: 'QUEEN',
    r: 'ROOK',
    b: 'BISHOP',
    n: 'KNIGHT',
  };
  return `${g.maxMoves}M · ${pieceCode[g.targetPiece]}`;
}

export function PuzzlePage({
  accountId,
  preferences,
  progression,
  onPuzzleSolved,
  trapMastery = {},
  equippedOpeningId = null,
  onEquipOpening,
  onTryOpeningInNormalPlay,
  onOpenLearn,
  initialMode = 'practice',
}: PuzzlePageProps) {
  const dailyInfo = getDailyPuzzleInfo(progression.questDate);
  const daily = dailyInfo.puzzle;
  const dailyCleared =
    Boolean(progression.questProgress['daily-puzzle']) ||
    progression.solvedPuzzles.includes(daily.id);

  // Unified sequential path frontier across all 80 challenges (#01 → #80)
  const frontierIdx = useMemo(() => {
    const idx = ALL_PUZZLES.findIndex((p) => !progression.solvedPuzzles.includes(p.id));
    return idx >= 0 ? idx : ALL_PUZZLES.length - 1;
  }, [progression.solvedPuzzles]);

  const isChallengeUnlocked = useCallback(
    (idx: number) =>
      import.meta.env.DEV ||
      idx <= frontierIdx ||
      progression.solvedPuzzles.includes(ALL_PUZZLES[idx]?.id ?? '') ||
      idx === dailyInfo.index,
    [dailyInfo.index, frontierIdx, progression.solvedPuzzles],
  );

  const initialOpening = useMemo(() => {
    if (!equippedOpeningId) return OPENING_LESSONS[0];
    return OPENING_LESSONS.find((o) => o.id === equippedOpeningId) ?? OPENING_LESSONS[0];
  }, [equippedOpeningId]);

  const [mode, setMode] = useState<PuzzleMode>(initialMode);
  const [puzzleIdx, setPuzzleIdx] = useState(frontierIdx);
  const [vaultPage, setVaultPage] = useState(() => Math.floor(frontierIdx / VAULT_PAGE_SIZE));
  const [activeChallengeIdx, setActiveChallengeIdx] = useState<number | null>(null);

  // Openings & Traps Handbook state
  const [opening, setOpening] = useState<OpeningLesson>(initialOpening);
  const [openingFilter, setOpeningFilter] = useState<OpeningFilter>('All');
  const [openingPage, setOpeningPage] = useState(() =>
    Math.floor(OPENING_LESSONS.indexOf(initialOpening) / OPENINGS_PER_PAGE),
  );
  const [drillMode, setDrillMode] = useState<DrillMode>('guided');
  const [masteredOpenings, setMasteredOpenings] = useState<string[]>(() =>
    loadMasteredOpenings(accountId),
  );
  const [lessonStepIdx, setLessonStepIdx] = useState(0);

  const chessRef = useRef<Chess>(new Chess());
  const [version, setVersion] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<LastMoveInfo | null>(null);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'solved'>('playing');
  const [showHint, setShowHint] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const [openingPose, setOpeningPose] = useState<SimonTutorPose>('thinking');
  const [openingPoseTick, setOpeningPoseTick] = useState(0);

  const reducedMotion =
    preferences.reducedFx ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const triggerOpeningPose = useCallback((pose: SimonTutorPose) => {
    setOpeningPose(pose);
    setOpeningPoseTick((n) => n + 1);
  }, []);

  const inOpenings = mode === 'openings';
  const lessonComplete = status === 'solved';
  const isMastered = (item: OpeningLesson) =>
    masteredOpenings.includes(item.id) ||
    progression.solvedPuzzles.includes(`opening-${item.id}`);

  const lessonSteps = useMemo(() => {
    const sim = new Chess();
    return opening.steps.map((step) => {
      const moveNumber = sim.moveNumber();
      const { from, to, san, piece, color } = sim.move(step.uci);
      return { ...step, from, to, san, piece, color, moveNumber };
    });
  }, [opening]);

  const currentStep = lessonSteps[lessonStepIdx];
  const revealStep = drillMode === 'guided' || showHint;

  const filteredOpenings = useMemo(
    () =>
      OPENING_LESSONS.filter((item) => {
        if (openingFilter === 'White') return item.side === 'w';
        if (openingFilter === 'Black') return item.side === 'b';
        if (openingFilter === 'Gambits') return item.style === 'Gambit';
        if (openingFilter === 'Traps') return item.style === 'Trap';
        return true;
      }),
    [openingFilter],
  );
  const lessonTotalPages = Math.max(1, Math.ceil(filteredOpenings.length / OPENINGS_PER_PAGE));
  const lessonPage = Math.min(openingPage, lessonTotalPages - 1);
  const lessonStart = lessonPage * OPENINGS_PER_PAGE;
  const visibleOpenings = filteredOpenings.slice(lessonStart, lessonStart + OPENINGS_PER_PAGE);

  const loadOpening = useCallback(
    (target: OpeningLesson, drill: DrillMode = drillMode) => {
      setMode('openings');
      setOpening(target);
      chessRef.current = new Chess();
      setDrillMode(drill);
      setLessonStepIdx(0);
      setSelectedSquare(null);
      setLastMove(null);
      setStatus('playing');
      setShowHint(false);
      setCheckmateFx(null);
      setVersion((v) => v + 1);
      triggerOpeningPose(target.style === 'Trap' ? 'laugh' : 'thinking');
    },
    [drillMode, triggerOpeningPose],
  );

  const nextOpening = () => {
    const next = (filteredOpenings.indexOf(opening) + 1) % filteredOpenings.length;
    setOpeningPage(Math.floor(next / OPENINGS_PER_PAGE));
    loadOpening(filteredOpenings[next], 'guided');
  };

  useEffect(() => {
    if (initialMode === 'openings') {
      loadOpening(initialOpening, 'guided');
    }
  }, []);

  const chess = chessRef.current;

  // Auto-play the opponent's replies inside Openings & Traps lessons
  useEffect(() => {
    if (!inOpenings || !currentStep || currentStep.color === opening.side) return;
    const timer = window.setTimeout(() => {
      const reply = chess.move(currentStep.uci);
      if (reply.captured) soundEngine.playCapture(preferences.soundEnabled);
      else soundEngine.playMove(preferences.soundEnabled);
      setLastMove({
        from: reply.from as Square,
        to: reply.to as Square,
        piece: reply.piece as PieceType,
        color: reply.color as PieceColor,
        captured: reply.captured as PieceType | undefined,
        ply: lessonStepIdx + 1,
      });
      setLessonStepIdx(lessonStepIdx + 1);
      setVersion((v) => v + 1);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [inOpenings, currentStep, opening.side, chess, preferences.soundEnabled, lessonStepIdx]);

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
    if (!inOpenings || !selectedSquare || lessonComplete) return map;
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
  }, [chess, inOpenings, lessonComplete, selectedSquare, version]);

  const checkedKingSquare = useMemo(() => {
    if (!inOpenings || !chess.inCheck()) return null;
    return findKingSquare(chess, chess.turn() as PieceColor);
  }, [chess, inOpenings, version]);

  const selectSquare = useCallback(
    (square: Square) => {
      if (!inOpenings || lessonComplete || chess.turn() !== opening.side) return;
      if (selectedSquare && legalTargets.has(square)) {
        attemptMove(selectedSquare, square);
        return;
      }
      const cell = boardPieces.get(square);
      if (cell && cell.color === opening.side) {
        setSelectedSquare((cur) => (cur === square ? null : square));
      } else {
        setSelectedSquare(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boardPieces, chess, inOpenings, legalTargets, lessonComplete, opening.side, selectedSquare],
  );

  const attemptMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (!inOpenings || lessonComplete || !currentStep || currentStep.color !== opening.side) {
        return false;
      }
      const expectedUci = currentStep.uci;
      if (`${from}${to}` !== expectedUci.slice(0, 4)) {
        soundEngine.playBlunder(preferences.soundEnabled);
        setShakeKey((k) => k + 1);
        setSelectedSquare(null);
        setStatus('wrong');
        triggerOpeningPose('mistake');
        return false;
      }

      const applied = chessRef.current.move({
        from,
        to,
        promotion: (expectedUci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
      });
      if (!applied) return false;

      setSelectedSquare(null);
      setShowHint(false);
      setStatus('playing');
      setLastMove({
        from: applied.from as Square,
        to: applied.to as Square,
        piece: applied.piece as PieceType,
        color: applied.color as PieceColor,
        captured: applied.captured as PieceType | undefined,
        ply: lessonStepIdx + 1,
      });

      const nextIdx = lessonStepIdx + 1;
      setLessonStepIdx(nextIdx);
      setVersion((v) => v + 1);

      if (nextIdx >= lessonSteps.length) {
        setStatus('solved');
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
                promotion: applied.promotion as 'q' | 'r' | 'b' | 'n' | undefined,
                isCastle: applied.flags.includes('k')
                  ? 'kingside'
                  : applied.flags.includes('q')
                    ? 'queenside'
                    : null,
              },
            );
            if (preferences.reducedFx) soundEngine.playCheckmate(preferences.soundEnabled);
            setCheckmateFx({
              loserKingSquare: loserKing,
              winner: applied.color as PieceColor,
              attackerSquare: attacker.square,
              attackerPiece: attacker.piece,
              finisherActive: !preferences.reducedFx,
            });
          } else {
            soundEngine.playCheckmate(preferences.soundEnabled);
          }
        } else {
          soundEngine.playVictory(preferences.soundEnabled);
        }

        if (!masteredOpenings.includes(opening.id)) {
          const updated = [...masteredOpenings, opening.id];
          setMasteredOpenings(updated);
          saveMasteredOpenings(updated, accountId);
        }
        const line = chessRef.current.history({ verbose: true }).map((m) => m.lan);
        onPuzzleSolved(`opening-${opening.id}`, line);
        triggerOpeningPose(chessRef.current.isCheckmate() ? 'mate' : 'good');
      } else if (applied.captured) {
        soundEngine.playCapture(preferences.soundEnabled);
        triggerOpeningPose('good');
      } else {
        soundEngine.playMove(preferences.soundEnabled);
        triggerOpeningPose('good');
      }
      return true;
    },
    [
      accountId,
      currentStep,
      inOpenings,
      lessonComplete,
      lessonStepIdx,
      lessonSteps.length,
      masteredOpenings,
      onPuzzleSolved,
      opening.id,
      opening.side,
      preferences.reducedFx,
      preferences.soundEnabled,
      triggerOpeningPose,
    ],
  );

  const openingTutor = useMemo((): {
    badge: string;
    tone: TutorBubbleTone;
    headline: string;
    meta: string;
    message: string;
  } => {
    const stepMeta = lessonComplete
      ? `${lessonSteps.length}/${lessonSteps.length}`
      : `Step ${Math.min(lessonStepIdx + 1, lessonSteps.length)}/${lessonSteps.length}`;

    if (lessonComplete) {
      return {
        badge: opening.style === 'Trap' ? 'TRAP SPRUNG!' : 'LINE MASTERED!',
        tone: 'mint',
        headline: opening.name,
        meta: stepMeta,
        message: opening.keyIdea,
      };
    }

    if (status === 'wrong') {
      return {
        badge: 'NOT QUITE',
        tone: 'crimson',
        headline: drillMode === 'guided' ? 'Follow the arrow!' : 'Try the book move!',
        meta: stepMeta,
        message:
          revealStep && currentStep
            ? `Play ${PIECE_DISPLAY_NAMES[currentStep.piece]} ${currentStep.from} → ${currentStep.to} (${currentStep.san}). ${currentStep.note}`
            : `Remember the key idea for ${opening.name} — or tap Show Move for a hint!`,
      };
    }

    if (currentStep && currentStep.color !== opening.side) {
      return {
        badge: 'REPLY',
        tone: 'neutral',
        headline: 'Watch the opponent…',
        meta: stepMeta,
        message: currentStep.note,
      };
    }

    if (showHint && currentStep) {
      return {
        badge: 'SIMON’S HINT',
        tone: 'amber',
        headline: `Play ${PIECE_DISPLAY_NAMES[currentStep.piece]} ${currentStep.from} → ${currentStep.to}`,
        meta: stepMeta,
        message: currentStep.note,
      };
    }

    const styleBadge =
      opening.style === 'Trap'
        ? 'TRAP LESSON'
        : opening.style === 'Gambit'
          ? 'GAMBIT LESSON'
          : 'OPENING LESSON';

    return {
      badge: styleBadge,
      tone: drillMode === 'drill' ? 'cobalt' : 'amber',
      headline:
        revealStep && currentStep
          ? `Play ${currentStep.san} · ${PIECE_DISPLAY_NAMES[currentStep.piece]} ${currentStep.from}→${currentStep.to}`
          : 'Your turn from memory',
      meta: stepMeta,
      message: revealStep && currentStep ? currentStep.note : opening.keyIdea,
    };
  }, [
    currentStep,
    drillMode,
    lessonComplete,
    lessonStepIdx,
    lessonSteps.length,
    opening.keyIdea,
    opening.name,
    opening.side,
    opening.style,
    revealStep,
    showHint,
    status,
  ]);

  const solutionArrow = useMemo(() => {
    if (!inOpenings || lessonComplete || !currentStep || currentStep.color !== opening.side || !revealStep) {
      return null;
    }
    return {
      from: currentStep.from as Square,
      to: currentStep.to as Square,
    };
  }, [currentStep, inOpenings, lessonComplete, opening.side, revealStep]);

  function coachHeading(): string {
    if (lessonComplete) return `Mastered · ${opening.name}!`;
    if (!currentStep) return '';
    const progress = `Step ${lessonStepIdx + 1}/${lessonSteps.length}`;
    if (currentStep.color !== opening.side) return `${progress} · Opponent replies…`;
    if (status === 'wrong') return `${progress} · Try the handbook move!`;
    if (!revealStep) return `${progress} · Your turn (from memory)`;
    const { piece, from, to, san } = currentStep;
    return `${progress} · ${PIECE_DISPLAY_NAMES[piece]} ${from} → ${to} (${san})`;
  }

  // Dedicated Focused Theater Solver Page (when a Challenge tile is launched)
  if (activeChallengeIdx !== null) {
    const activePuzzle = ALL_PUZZLES[activeChallengeIdx] ?? ALL_PUZZLES[0];
    const prevUnlocked = activeChallengeIdx > 0 && isChallengeUnlocked(activeChallengeIdx - 1);
    const nextSequentialIdx = activeChallengeIdx + 1;
    const nextDirectlyUnlocked =
      nextSequentialIdx < ALL_PUZZLES.length && isChallengeUnlocked(nextSequentialIdx);
    const nextTargetIdx = nextDirectlyUnlocked ? nextSequentialIdx : frontierIdx;
    const nextLabel = nextDirectlyUnlocked
      ? 'Next Challenge'
      : `Continue Path (#${String(frontierIdx + 1).padStart(2, '0')})`;

    return (
      <PuzzleSolverView
        puzzle={activePuzzle}
        challengeNumber={activeChallengeIdx + 1}
        totalChallenges={ALL_PUZZLES.length}
        isDaily={activePuzzle === daily}
        alreadySolved={progression.solvedPuzzles.includes(activePuzzle.id)}
        accountId={accountId}
        preferences={preferences}
        canPrev={prevUnlocked}
        canNext={nextDirectlyUnlocked}
        nextLabel={nextLabel}
        onSolved={(id, line) => onPuzzleSolved(id, line)}
        onNext={() => {
          setActiveChallengeIdx(nextTargetIdx);
          setPuzzleIdx(nextTargetIdx);
          setVaultPage(Math.floor(nextTargetIdx / VAULT_PAGE_SIZE));
        }}
        onPrev={() => {
          if (!prevUnlocked) return;
          const prevIdx = activeChallengeIdx - 1;
          setActiveChallengeIdx(prevIdx);
          setPuzzleIdx(prevIdx);
          setVaultPage(Math.floor(prevIdx / VAULT_PAGE_SIZE));
        }}
        onBack={() => {
          setPuzzleIdx(activeChallengeIdx);
          setVaultPage(Math.floor(activeChallengeIdx / VAULT_PAGE_SIZE));
          setActiveChallengeIdx(null);
        }}
      />
    );
  }

  const vaultTotalPages = Math.max(1, Math.ceil(ALL_PUZZLES.length / VAULT_PAGE_SIZE));
  const safeVaultPage = Math.min(vaultPage, vaultTotalPages - 1);
  const vaultStart = safeVaultPage * VAULT_PAGE_SIZE;
  const visibleVaultIndices = Array.from(
    { length: Math.min(VAULT_PAGE_SIZE, ALL_PUZZLES.length - vaultStart) },
    (_, offset) => vaultStart + offset,
  );
  const firstPagePuzzle = ALL_PUZZLES[vaultStart];
  const lastPagePuzzle = ALL_PUZZLES[Math.min(ALL_PUZZLES.length - 1, vaultStart + VAULT_PAGE_SIZE - 1)];
  const stageMeta = {
    label: VAULT_STAGE_LABELS[safeVaultPage] ?? `Stage ${safeVaultPage + 1}`,
    eloRange:
      firstPagePuzzle && lastPagePuzzle
        ? `${getPuzzleElo(firstPagePuzzle)}–${getPuzzleElo(lastPagePuzzle)} ELO`
        : '',
  };

  const jumpToVaultPage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(vaultTotalPages - 1, nextPage));
    setVaultPage(clamped);
    const start = clamped * VAULT_PAGE_SIZE;
    const end = Math.min(ALL_PUZZLES.length, start + VAULT_PAGE_SIZE);
    if (puzzleIdx < start || puzzleIdx >= end) {
      setPuzzleIdx(start);
    }
  };

  const launchDailyChallenge = () => {
    setVaultPage(Math.floor(dailyInfo.index / VAULT_PAGE_SIZE));
    setPuzzleIdx(dailyInfo.index);
    setActiveChallengeIdx(dailyInfo.index);
  };

  const jumpToFrontier = () => {
    setVaultPage(Math.floor(frontierIdx / VAULT_PAGE_SIZE));
    setPuzzleIdx(frontierIdx);
  };

  const solvedVaultCount = ALL_PUZZLES.filter((p) =>
    progression.solvedPuzzles.includes(p.id),
  ).length;
  const safePuzzleIdx = Math.min(puzzleIdx, ALL_PUZZLES.length - 1);
  const selectedVaultPuzzle = ALL_PUZZLES[safePuzzleIdx] ?? ALL_PUZZLES[0];
  const selectedVaultElo = getPuzzleElo(selectedVaultPuzzle);
  const selectedVaultSolved = progression.solvedPuzzles.includes(selectedVaultPuzzle.id);
  const selectedVaultUnlocked = isChallengeUnlocked(safePuzzleIdx);

  const title = inOpenings ? 'Openings & Traps' : 'King Simon’s Challenges';
  const description = inOpenings
    ? 'Study openings, gambits, and traps move by move — then drill them from memory or equip them in Normal Play.'
    : 'Pick any challenge tile to enter the dedicated 3D Tutor Board with King Simon.';

  return (
    <main className="subpage" aria-label={title}>
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          <div className="dash-balances">
            <div
              className="subpage-tabs !max-w-none grid-cols-2 sm:grid-cols-[repeat(2,max-content)]"
              role="tablist"
              aria-label="Training mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'practice'}
                aria-pressed={mode === 'practice'}
                className="dash-chip mode-tab"
                onClick={() => setMode('practice')}
              >
                Challenges
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'openings'}
                aria-pressed={mode === 'openings'}
                className="dash-chip mode-tab"
                onClick={() => loadOpening(opening)}
              >
                <BookOpen />
                Openings &amp; Traps
              </button>
            </div>
            <span className="hud-pill streak">
              <WinStreakFlameIcon value={progression.puzzleStreak} />
              {inOpenings
                ? `${OPENING_LESSONS.filter(isMastered).length}/${OPENING_LESSONS.length} Mastered`
                : `${progression.puzzleStreak} streak`}
            </span>
          </div>
        </header>

        {mode === 'practice' ? (
          /* Direction A: Tactical Vault Grid (5x4 Numbered Challenge Matrix + King Simon Briefing Rail — NO Board on Hub) */
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
            {/* Left/Center: 5x4 Unified Sequential Path Matrix (All 80 Challenges) */}
            <IvoryCard className="grid gap-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-display text-base leading-none text-ink sm:text-lg">
                    {stageMeta.label}
                  </span>
                  {stageMeta.eloRange && (
                    <PillBadge tone="cobalt">{stageMeta.eloRange}</PillBadge>
                  )}
                  <PillBadge tone="mint" className="gap-1">
                    <Star className="size-3 fill-current" />
                    {solvedVaultCount}/{ALL_PUZZLES.length}
                    <span className="opacity-75">
                      · {safeVaultPage + 1}/{vaultTotalPages}
                    </span>
                  </PillBadge>
                </div>

                <div className="flex shrink-0 items-center gap-1.5" aria-label="Challenge page controls">
                  <button
                    type="button"
                    aria-label="Previous page"
                    title="Previous page"
                    disabled={safeVaultPage <= 0}
                    onClick={() => jumpToVaultPage(safeVaultPage - 1)}
                    className="grid size-9 cursor-pointer place-items-center rounded-xl border-2 border-sand bg-surface-2 text-ink shadow-lip-sm transition-transform hover:border-cobalt hover:bg-surface active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next page"
                    title="Next page"
                    disabled={safeVaultPage >= vaultTotalPages - 1}
                    onClick={() => jumpToVaultPage(safeVaultPage + 1)}
                    className="grid size-9 cursor-pointer place-items-center rounded-xl border-2 border-sand bg-surface-2 text-ink shadow-lip-sm transition-transform hover:border-cobalt hover:bg-surface active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              {/* Tactile 5x4 Sequential Path Grid */}
              <div
                className="grid grid-cols-4 gap-2.5 sm:grid-cols-5"
                role="grid"
                aria-label="Tactical challenge grid"
              >
                {visibleVaultIndices.map((idx) => {
                  const item = ALL_PUZZLES[idx];
                  const done = progression.solvedPuzzles.includes(item.id);
                  const unlocked = isChallengeUnlocked(idx);
                  const isFrontier = idx === frontierIdx && !done;
                  const isSelected = idx === safePuzzleIdx;
                  const isDailyTile = item === daily;
                  const numLabel = String(idx + 1).padStart(2, '0');
                  const tierDotClass =
                    item.difficulty === 'Warmup'
                      ? 'bg-mint'
                      : item.difficulty === 'Tactical'
                        ? 'bg-cobalt'
                        : 'bg-tangerine';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={isSelected}
                      aria-disabled={!unlocked}
                      title={
                        unlocked
                          ? `#${numLabel} ${item.title} · ${item.goal ? `Solve in ${item.goal.maxMoves} moves` : item.theme} (${getPuzzleElo(item)} Elo) — Double-click to start`
                          : `#${numLabel} Locked · Clear Challenge #${String(frontierIdx + 1).padStart(2, '0')} to progress along the path`
                      }
                      onClick={() => setPuzzleIdx(idx)}
                      onDoubleClick={() => {
                        setPuzzleIdx(idx);
                        if (unlocked) setActiveChallengeIdx(idx);
                      }}
                      className={cn(
                        'relative flex aspect-[1/0.92] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[15px] border-2 px-1 py-2 transition-transform duration-100',
                        unlocked && 'active:translate-y-1 active:shadow-none',
                        done
                          ? 'border-mint-lip bg-mint text-white shadow-lip-mint'
                          : !unlocked
                            ? 'border-sand/80 bg-surface-2/70 text-muted opacity-65 hover:opacity-85'
                            : isDailyTile && !isSelected
                              ? 'border-amber bg-amber-tint text-ink shadow-lip-amber'
                              : isFrontier && !isSelected
                                ? 'border-cobalt bg-cobalt-tint/60 text-cobalt-lip shadow-lip-cobalt'
                                : 'border-sand bg-surface-2 text-ink shadow-lip hover:border-cobalt hover:bg-surface',
                        isSelected &&
                          (done
                            ? 'ring-4 ring-cobalt/35'
                            : !unlocked
                              ? 'border-sand bg-surface opacity-90 ring-4 ring-sand/60'
                              : 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt ring-4 ring-cobalt/20'),
                      )}
                    >
                      {isDailyTile ? (
                        <span className="absolute -top-2.5 rounded-md border-[1.5px] border-amber-lip bg-amber px-1.5 py-0.5 font-mono text-[8.5px] leading-none font-extrabold text-ink uppercase">
                          Daily
                        </span>
                      ) : isFrontier ? (
                        <span className="absolute -top-2.5 rounded-md border-[1.5px] border-cobalt-lip bg-cobalt px-1.5 py-0.5 font-mono text-[8.5px] leading-none font-extrabold text-white uppercase">
                          Next
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          'absolute top-1.5 right-1.5 size-[7px] rounded-full',
                          done ? 'bg-white/80' : unlocked ? tierDotClass : 'bg-sand',
                        )}
                        aria-hidden="true"
                      />
                      <span className="font-display text-xl leading-none font-normal">
                        {done ? '★' : unlocked ? numLabel : <Lock className="size-4 text-muted" />}
                      </span>
                      <span
                        className={cn(
                          'max-w-full truncate font-mono text-[9.5px] leading-none font-extrabold uppercase',
                          done
                            ? 'text-white/90'
                            : !unlocked
                              ? 'text-muted'
                              : isSelected
                                ? 'text-cobalt-lip'
                                : 'text-muted',
                        )}
                      >
                        {done || !unlocked
                          ? `#${numLabel}`
                          : item.goal
                            ? shortOpenGoalTag(item)
                            : item.theme.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Primary Bottom Launch CTA */}
              {selectedVaultUnlocked ? (
                <ChunkyButton
                  variant={selectedVaultSolved ? 'mint' : 'primary'}
                  size="lg"
                  className="w-full justify-center"
                  onClick={() => setActiveChallengeIdx(safePuzzleIdx)}
                >
                  <Play className="size-4 fill-current" />
                  <span>
                    {selectedVaultSolved ? 'Replay' : 'Solve'} Challenge #
                    {String(safePuzzleIdx + 1).padStart(2, '0')}
                  </span>
                  <span className="rounded-lg bg-black/15 px-2 py-1 font-mono text-[11px] leading-none font-extrabold">
                    {selectedVaultPuzzle.goal
                      ? `${selectedVaultPuzzle.goal.maxMoves} MOVES · ${selectedVaultElo} ELO`
                      : `${selectedVaultElo} ELO`}
                  </span>
                </ChunkyButton>
              ) : (
                <ChunkyButton
                  variant="secondary"
                  size="lg"
                  className="w-full justify-center"
                  onClick={jumpToFrontier}
                >
                  <Lock className="size-4" />
                  <span>
                    Locked · Continue at Challenge #{String(frontierIdx + 1).padStart(2, '0')}
                  </span>
                </ChunkyButton>
              )}
            </IvoryCard>

            {/* Right Rail: Today's Daily Spotlight + King Simon Briefing + Bridges */}
            <aside className="grid gap-3.5">
              {/* Today's Daily Challenge Spotlight (Weekly Difficulty Ramp) */}
              <div className="grid gap-2.5 rounded-[20px] border-2 border-amber bg-amber-tint p-4 shadow-lip-amber">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-amber bg-surface px-2.5 py-0.5 font-mono text-[10px] font-extrabold tracking-wider text-amber-ink uppercase">
                    <Calendar className="size-3" />
                    {dailyInfo.dayLabel} · {dailyInfo.tier} Daily
                  </span>
                  <span className="font-mono text-[10.5px] font-extrabold text-amber-ink">
                    {progression.questDate}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="m-0 truncate font-display text-base leading-tight text-ink">
                      #{String(dailyInfo.index + 1).padStart(2, '0')} · {daily.title}
                    </h2>
                    <p className="mt-0.5 mb-0 font-mono text-[11px] font-extrabold text-muted">
                      {daily.theme} · {getPuzzleElo(daily)} ELO
                    </p>
                  </div>
                  {dailyCleared ? (
                    <PillBadge tone="mint">✓ Cleared</PillBadge>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border-2 border-amber bg-surface px-2 py-1 font-mono text-[10.5px] font-extrabold text-cobalt-lip">
                      <DiamondIcon value={daily.diamondReward} />+{daily.diamondReward}
                    </span>
                  )}
                </div>

                <ChunkyButton
                  variant={dailyCleared ? 'mint' : 'tangerine'}
                  size="sm"
                  className="w-full justify-center"
                  onClick={launchDailyChallenge}
                >
                  <Star className="size-3.5 fill-current" />
                  {dailyCleared ? 'Replay Today’s Daily' : 'Play Today’s Daily'}
                </ChunkyButton>
              </div>

              {/* King Simon Challenge Briefing Card */}
              <IvoryCard className="grid gap-3.5 p-4">
                <div className="flex items-center gap-3">
                  <img
                    src="/king/portrait.webp"
                    alt="King Simon"
                    draggable={false}
                    className="size-[60px] shrink-0 rounded-2xl border-2 border-sand bg-cobalt-tint object-contain p-1"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      {selectedVaultPuzzle.goal && (
                        <PillBadge tone="amber">
                          Solve in {selectedVaultPuzzle.goal.maxMoves} moves
                        </PillBadge>
                      )}
                      <PillBadge tone={selectedVaultSolved ? 'mint' : 'cobalt'}>
                        {selectedVaultPuzzle.theme}
                      </PillBadge>
                      {selectedVaultPuzzle === daily && (
                        <PillBadge tone="amber">Daily</PillBadge>
                      )}
                    </div>
                    <h2 className="m-0 truncate font-display text-lg leading-tight text-ink">
                      #{String(safePuzzleIdx + 1).padStart(2, '0')} · {selectedVaultPuzzle.title}
                    </h2>
                  </div>
                </div>

                <div className="rounded-2xl border-2 border-sand bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed font-semibold text-ink">
                  <div className="mb-0.5 font-mono text-[10px] font-extrabold tracking-wider text-muted uppercase">
                    King Simon · Tutor Briefing
                  </div>
                  {selectedVaultUnlocked
                    ? `“${getPuzzleTeaser(selectedVaultPuzzle)}”`
                    : `“Not so fast! Clear Challenge #${String(frontierIdx + 1).padStart(2, '0')} (${ALL_PUZZLES[frontierIdx].title}) first to unlock the next steps on the path.”`}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!selectedVaultUnlocked ? (
                    <PillBadge tone="neutral" className="gap-1">
                      <Lock className="size-3" />
                      Locked
                    </PillBadge>
                  ) : selectedVaultSolved || !accountId ? (
                    <PillBadge tone="mint">
                      {selectedVaultSolved ? '✓ Completed' : 'Practice Mode'}
                    </PillBadge>
                  ) : (
                    <>
                      <PillBadge tone="amber">+{selectedVaultPuzzle.xpReward} XP</PillBadge>
                      <PillBadge tone="cobalt" className="gap-1">
                        <DiamondIcon value={selectedVaultPuzzle.diamondReward} />+
                        {selectedVaultPuzzle.diamondReward}
                      </PillBadge>
                    </>
                  )}
                  <PillBadge tone="neutral">{selectedVaultPuzzle.difficulty}</PillBadge>
                  <PillBadge tone="neutral">{selectedVaultElo} Elo</PillBadge>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-sand bg-surface-2 px-3 py-2 font-mono text-[11px] font-extrabold text-muted">
                  <span>Your Puzzle Record</span>
                  <span className="text-ink">
                    🔥 {progression.puzzleStreak} Streak · ★ {solvedVaultCount} Cleared
                  </span>
                </div>

                {selectedVaultUnlocked ? (
                  <ChunkyButton
                    variant="primary"
                    size="md"
                    className="w-full"
                    onClick={() => setActiveChallengeIdx(safePuzzleIdx)}
                  >
                    Solve with King Simon
                    <ArrowRight className="size-4" />
                  </ChunkyButton>
                ) : (
                  <ChunkyButton
                    variant="secondary"
                    size="md"
                    className="w-full"
                    onClick={jumpToFrontier}
                  >
                    <Lock className="size-4" />
                    Go to Challenge #{String(frontierIdx + 1).padStart(2, '0')}
                  </ChunkyButton>
                )}
              </IvoryCard>

              {/* Quick Bridge to Openings, Gambits & Traps */}
              <button
                type="button"
                onClick={() => loadOpening(opening)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[20px] border-2 border-amber bg-amber-tint px-4 py-3.5 text-left text-ink shadow-lip-amber transition-transform hover:brightness-[0.98] active:translate-y-1 active:shadow-none"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-display text-base leading-tight text-ink">
                    <BookOpen className="size-4 text-amber-ink" />
                    Openings, Gambits &amp; Traps
                  </div>
                  <p className="mt-0.5 mb-0 text-xs font-semibold text-muted">
                    {OPENING_LESSONS.length} lines · Study or equip a trap for Normal Play
                  </p>
                </div>
                <span className="shrink-0 rounded-xl border-2 border-amber bg-surface px-2.5 py-1.5 font-mono text-[11px] font-extrabold text-amber-ink uppercase">
                  Open →
                </span>
              </button>

              {/* Bridge to Learn with King Simon */}
              {onOpenLearn && (
                <button
                  type="button"
                  onClick={onOpenLearn}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[20px] border-2 border-cobalt bg-cobalt-tint px-4 py-3.5 text-left text-ink shadow-lip-cobalt-sm transition-transform hover:brightness-[0.98] active:translate-y-0.5 active:shadow-none"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <GraduationCap className="size-5 shrink-0 text-cobalt" />
                    <span className="min-w-0">
                      <strong className="block font-display text-sm leading-tight text-cobalt-lip">
                        Need a refresher on fundamentals?
                      </strong>
                      <small className="block text-xs font-semibold text-muted">
                        Train step-by-step with King Simon in Learn
                      </small>
                    </span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 text-cobalt-lip" />
                </button>
              )}
            </aside>
          </div>
        ) : (
          /* Combined Openings, Gambits & Traps Handbook */
          <div className="grid grid-cols-1 items-start gap-[22px] lg:grid-cols-[minmax(0,min(47%,500px))_minmax(0,1fr)]">
            <div className="mx-auto w-full max-w-[540px]" data-king-tutor="">
              <ChessBoard
                boardPieces={boardPieces}
                turn={chess.turn() as PieceColor}
                orientation={opening.side}
                pieceSet={preferences.pieceSet}
                boardTheme={preferences.boardTheme}
                trailFx={preferences.trailFx}
                selectedSquare={selectedSquare}
                legalTargets={legalTargets}
                lastMove={lastMove}
                hintArrow={solutionArrow}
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
                    pose={openingPose}
                    poseKey={openingPoseTick}
                    reduced={reducedMotion}
                    badge={openingTutor.badge}
                    tone={openingTutor.tone}
                    headline={openingTutor.headline}
                    meta={openingTutor.meta}
                    message={openingTutor.message}
                  />
                }
                reducedFx={preferences.reducedFx}
                disabled={lessonComplete || chess.turn() !== opening.side}
                allowedColors={[opening.side]}
                onSelectSquare={selectSquare}
                onAttemptMove={attemptMove}
                onConfirmPromotion={() => {}}
                onCancelPromotion={() => {}}
                onClearSelection={() => setSelectedSquare(null)}
              />
            </div>

            <div className="grid gap-4">
              <IvoryCard className="grid gap-3.5 p-5" aria-label="Active opening or trap lesson">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-baseline gap-2">
                    <h2 className="m-0 font-display text-xl leading-tight font-normal text-ink">
                      {opening.name}
                    </h2>
                    <small className="font-mono text-xs font-extrabold text-muted">
                      {opening.eco}
                    </small>
                  </div>
                  <PillBadge tone={opening.style === 'Trap' ? 'amber' : 'mint'}>
                    {opening.side === 'w' ? 'White' : 'Black'} · {opening.style}
                    {(trapMastery[opening.id] ?? 0) > 0
                      ? ` · Sprung ${trapMastery[opening.id]}×`
                      : ''}
                  </PillBadge>
                </div>

                {/* Guided vs Memory Drill Mode Switch */}
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Learning mode">
                  <button
                    type="button"
                    aria-pressed={drillMode === 'guided'}
                    onClick={() => loadOpening(opening, 'guided')}
                    className={cn(
                      'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 font-sans text-xs font-extrabold uppercase transition-transform active:translate-y-0.5 active:shadow-none',
                      drillMode === 'guided'
                        ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
                        : 'border-sand bg-surface-2 text-muted shadow-lip-sm hover:bg-surface hover:text-ink',
                    )}
                  >
                    <BookOpen className="size-4" /> Guided (Arrows)
                  </button>
                  <button
                    type="button"
                    aria-pressed={drillMode === 'drill'}
                    onClick={() => loadOpening(opening, 'drill')}
                    className={cn(
                      'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 font-sans text-xs font-extrabold uppercase transition-transform active:translate-y-0.5 active:shadow-none',
                      drillMode === 'drill'
                        ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
                        : 'border-sand bg-surface-2 text-muted shadow-lip-sm hover:bg-surface hover:text-ink',
                    )}
                  >
                    <GraduationCap className="size-4" /> Memory Drill
                  </button>
                </div>

                <p className="m-0 text-[14.5px] leading-snug font-medium text-ink">
                  {opening.summary}
                </p>

                {/* Visual Lesson Line Strip */}
                <div
                  className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-sand bg-surface-2 px-2.5 py-2"
                  aria-label="Opening move sequence"
                >
                  {lessonSteps.map((step, idx) => {
                    const isDone = lessonComplete || idx < lessonStepIdx;
                    const isCurrent = !lessonComplete && idx === lessonStepIdx;
                    const revealPill =
                      isDone || drillMode === 'guided' || (isCurrent && showHint);
                    return (
                      <span
                        key={`${opening.id}-${idx}`}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 font-mono text-[11.5px] leading-none font-bold',
                          isDone
                            ? 'border-mint bg-mint-tint text-mint-ink'
                            : isCurrent
                              ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
                              : 'border-transparent bg-surface text-muted opacity-65',
                        )}
                        title={
                          revealPill
                            ? `${step.moveNumber}${step.color === 'w' ? '.' : '...'} ${step.san} · ${step.note}`
                            : `Step ${idx + 1} (Memory Drill)`
                        }
                      >
                        {(step.color === 'w' || idx === 0) && (
                          <em className="mr-0.5 not-italic opacity-70">
                            {step.moveNumber}
                            {step.color === 'w' ? '.' : '…'}
                          </em>
                        )}
                        {revealPill ? (
                          <>
                            <img
                              className="size-4 shrink-0 object-contain"
                              src={getPieceAssetPath(step.color, step.piece, preferences.pieceSet)}
                              alt={PIECE_DISPLAY_NAMES[step.piece]}
                              draggable={false}
                            />
                            <b>{step.san}</b>
                          </>
                        ) : (
                          <b className="px-1 text-muted">?</b>
                        )}
                      </span>
                    );
                  })}
                </div>

                {/* Live Move-by-Move Coach Explanation */}
                <div
                  className={cn(
                    'rounded-xl border-2 px-3 py-2.5',
                    lessonComplete
                      ? 'border-mint bg-mint-tint'
                      : status === 'wrong'
                        ? 'border-crimson bg-crimson-tint'
                        : 'border-sand bg-surface-2',
                  )}
                  role="status"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="grid size-9 shrink-0 place-items-center rounded-lg border border-sand bg-surface"
                      aria-hidden="true"
                    >
                      {lessonComplete ? (
                        <img
                          className="size-7 object-contain"
                          src={getPieceAssetPath(opening.side, 'k', preferences.pieceSet)}
                          alt=""
                          draggable={false}
                        />
                      ) : currentStep && revealStep ? (
                        <img
                          className="size-7 object-contain"
                          src={getPieceAssetPath(
                            currentStep.color,
                            currentStep.piece,
                            preferences.pieceSet,
                          )}
                          alt=""
                          draggable={false}
                        />
                      ) : (
                        <span className="font-mono text-base font-extrabold text-muted">?</span>
                      )}
                    </span>
                    <div className="grid min-w-0 gap-0.5">
                      <b
                        className={cn(
                          'font-mono text-[11.5px] leading-tight font-extrabold uppercase',
                          lessonComplete
                            ? 'text-mint-ink'
                            : status === 'wrong'
                              ? 'text-crimson-lip'
                              : 'text-ink',
                        )}
                      >
                        {coachHeading()}
                      </b>
                      <span className="text-[13px] leading-snug font-medium text-ink">
                        {lessonComplete
                          ? opening.keyIdea
                          : revealStep || currentStep?.color !== opening.side
                            ? currentStep?.note
                            : opening.keyIdea}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {lessonComplete ? (
                    drillMode === 'guided' ? (
                      <ChunkyButton
                        variant="primary"
                        size="sm"
                        onClick={() => loadOpening(opening, 'drill')}
                      >
                        <GraduationCap className="size-4" />
                        Drill from Memory
                      </ChunkyButton>
                    ) : (
                      <ChunkyButton variant="primary" size="sm" onClick={nextOpening}>
                        Next Line
                        <ArrowRight className="size-4" />
                      </ChunkyButton>
                    )
                  ) : (
                    <ChunkyButton
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setShowHint(true);
                        triggerOpeningPose('missed');
                      }}
                      disabled={drillMode === 'guided' || currentStep?.color !== opening.side}
                    >
                      <Lightbulb className="size-4" />
                      Show Move
                    </ChunkyButton>
                  )}
                  <ChunkyButton
                    variant="secondary"
                    size="sm"
                    onClick={() => loadOpening(opening, drillMode)}
                  >
                    <RotateCcw className="size-4" />
                    Restart Line
                  </ChunkyButton>
                </div>

                {/* Equip Trap / Opening for Normal Play (Strictly Disabled in Rated) */}
                {(onEquipOpening || onTryOpeningInNormalPlay) && (
                  <div className="grid gap-2 rounded-xl border-2 border-amber/70 bg-amber-tint/50 p-3">
                    <span className="font-mono text-[11px] leading-snug font-extrabold text-amber-ink">
                      {equippedOpeningId === opening.id
                        ? 'Equipped for Normal Play · Disabled in Rated games'
                        : 'Equip to practice this opening or trap in Normal Play · Off in Rated'}
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      {onEquipOpening && (
                        <ChunkyButton
                          variant={equippedOpeningId === opening.id ? 'mint' : 'secondary'}
                          size="sm"
                          onClick={() =>
                            onEquipOpening(equippedOpeningId === opening.id ? null : opening.id)
                          }
                        >
                          {equippedOpeningId === opening.id ? (
                            <>
                              <Check className="size-4" /> Equipped
                            </>
                          ) : (
                            <>Equip {opening.style === 'Trap' ? 'Trap' : 'Line'}</>
                          )}
                        </ChunkyButton>
                      )}
                      {onTryOpeningInNormalPlay && (
                        <ChunkyButton
                          variant="primary"
                          size="sm"
                          onClick={() => onTryOpeningInNormalPlay(opening.id)}
                        >
                          <Swords className="size-4" />
                          Try in Normal Play
                        </ChunkyButton>
                      )}
                    </div>
                  </div>
                )}
              </IvoryCard>

              <IvoryCard className="grid gap-3.5 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="m-0 font-display text-lg font-normal text-ink">
                    Openings, Gambits &amp; Traps
                  </h2>
                  <small className="font-mono text-xs font-bold text-muted">
                    {lessonStart + 1}–{lessonStart + visibleOpenings.length} of{' '}
                    {filteredOpenings.length}
                  </small>
                </div>

                <div
                  className="flex flex-wrap gap-1.5"
                  role="tablist"
                  aria-label="Filter openings and traps"
                >
                  {OPENING_FILTERS.map((tab) => {
                    const active = openingFilter === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-pressed={active}
                        onClick={() => {
                          setOpeningFilter(tab);
                          setOpeningPage(0);
                        }}
                        className={cn(
                          'min-h-[30px] flex-1 cursor-pointer rounded-xl border-2 px-2 py-1 font-sans text-[11.5px] font-extrabold whitespace-nowrap uppercase transition-colors',
                          active
                            ? 'border-cobalt bg-cobalt-tint text-cobalt-lip shadow-lip-cobalt-sm'
                            : 'border-sand bg-surface-2 text-muted hover:bg-surface hover:text-ink',
                        )}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>

                <div className="grid gap-2">
                  {visibleOpenings.map((item) => {
                    const mastered = isMastered(item);
                    const isEquipped = equippedOpeningId === item.id;
                    const active = item === opening;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => loadOpening(item)}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-2 px-3 py-2.5 text-left transition-transform active:translate-y-0.5 active:shadow-none',
                          active
                            ? 'border-cobalt bg-cobalt-tint shadow-lip-cobalt-sm'
                            : 'border-sand bg-surface-2 shadow-lip-sm hover:bg-surface',
                        )}
                      >
                        <span className="inline-flex min-w-0 items-center gap-2.5">
                          <img
                            className="size-6 shrink-0 object-contain drop-shadow-[0_1.5px_1.5px_rgba(6,12,28,0.45)]"
                            src={getPieceAssetPath(item.side, 'n', preferences.pieceSet)}
                            alt={item.side === 'w' ? 'White' : 'Black'}
                            draggable={false}
                          />
                          <span className="min-w-0">
                            <b
                              className={cn(
                                'block truncate font-display text-sm leading-tight font-normal',
                                active ? 'text-cobalt-lip' : 'text-ink',
                              )}
                            >
                              {item.name}{' '}
                              <em className="ml-1 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-amber-ink not-italic">
                                {item.eco}
                              </em>
                              {item.style === 'Trap' && (
                                <em className="ml-1 rounded bg-crimson-tint px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-extrabold tracking-wide text-crimson-lip not-italic">
                                  TRAP
                                </em>
                              )}
                            </b>
                            <small className="block font-mono text-[11px] font-bold text-muted">
                              {item.side === 'w' ? 'White' : 'Black'} · {item.style}
                            </small>
                          </span>
                        </span>
                        {isEquipped ? (
                          <PillBadge tone="amber" className="shrink-0">
                            Equipped
                          </PillBadge>
                        ) : mastered ? (
                          <Check
                            className="size-4 shrink-0 text-mint-lip"
                            aria-label="Mastered"
                          />
                        ) : (
                          <small className="shrink-0 font-mono text-[11px] font-bold text-muted">
                            {item.steps.length} plies
                          </small>
                        )}
                      </button>
                    );
                  })}
                </div>

                {lessonTotalPages > 1 && (
                  <nav
                    className="flex items-center justify-between gap-2 border-t-2 border-sand pt-2.5"
                    aria-label="Opening handbook pages"
                  >
                    <ChunkyButton
                      variant="secondary"
                      size="sm"
                      disabled={lessonPage <= 0}
                      onClick={() => setOpeningPage((p) => Math.max(0, p - 1))}
                      aria-label="Previous opening page"
                    >
                      <ChevronLeft className="size-4" />
                      Prev
                    </ChunkyButton>
                    <div className="inline-flex items-center gap-1.5" aria-live="polite">
                      {Array.from({ length: lessonTotalPages }, (_, i) => (
                        <button
                          key={i}
                          type="button"
                          aria-label={`Page ${i + 1}`}
                          aria-current={i === lessonPage ? 'page' : undefined}
                          onClick={() => setOpeningPage(i)}
                          className={cn(
                            'grid size-8 cursor-pointer place-items-center rounded-lg border-2 font-mono text-xs font-extrabold transition-colors',
                            i === lessonPage
                              ? 'border-cobalt bg-cobalt text-white shadow-lip-cobalt-sm'
                              : 'border-sand bg-surface text-muted shadow-lip-sm hover:border-cobalt hover:text-ink',
                          )}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                    <ChunkyButton
                      variant="secondary"
                      size="sm"
                      disabled={lessonPage >= lessonTotalPages - 1}
                      onClick={() =>
                        setOpeningPage((p) => Math.min(lessonTotalPages - 1, p + 1))
                      }
                      aria-label="Next opening page"
                    >
                      Next
                      <ChevronRight className="size-4" />
                    </ChunkyButton>
                  </nav>
                )}
              </IvoryCard>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
