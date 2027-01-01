import { startServerRush } from '../../lib/accountClient';
import { buildRushOrder, dailyPuzzle, RUSH_DURATION_SEC, RUSH_MAX_HEARTS } from '@arcade-chess/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Flame,
  GraduationCap,
  Heart,
  Lightbulb,
  RotateCcw,
  Swords,
  Timer,
  Trophy,
} from 'lucide-react';
import {
  findCheckmateAttacker,
  findKingSquare,
  getPieceAssetPath,
  type PieceColor,
  type PieceType,
  type Square,
  type UserPreferences,
} from '@arcade-chess/shared';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import { PIECE_DISPLAY_NAMES } from '../../lib/boardArrows';
import type { ProgressionState } from '../../lib/progression';
import { remainingRushSeconds, solvesPuzzleStep, TACTICAL_PUZZLES, type TacticalPuzzle } from '../../lib/puzzles';
import {
  OPENING_LESSONS,
  loadMasteredOpenings,
  saveMasteredOpenings,
  type OpeningLesson,
} from '../../lib/openingLessons';
import { MATE_GROUPS, MATE_LESSONS, type MateLesson } from '../../lib/mateLessons';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard, type CheckmateFxState } from '../board/ChessBoard';
import { DiamondIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';

interface PuzzlePageProps {
  accountId: string | null;
  rushBest: number;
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

type PuzzleMode = 'practice' | 'rush' | 'openings' | 'mates';
type Lesson = OpeningLesson | MateLesson;
type DifficultyFilter = 'All' | TacticalPuzzle['difficulty'];
const OPENING_FILTERS = ['All', 'Traps', 'Gambits', 'White', 'Black'] as const;
type OpeningFilter = (typeof OPENING_FILTERS)[number];
type DrillMode = 'guided' | 'drill';

function lessonBoard(lesson: Lesson) {
  return new Chess('fen' in lesson ? lesson.fen : undefined);
}

function lessonLabel(lesson: Lesson) {
  const side = lesson.side === 'w' ? 'White' : 'Black';
  if ('style' in lesson) return `${side} · ${lesson.style}`;
  return `${side} · ${lesson.group === 'Traps' ? 'Opening trap' : lesson.group}`;
}

const PUZZLES_PER_PAGE = 4;

export function PuzzlePage({
  accountId,
  rushBest,
  preferences,
  progression,
  onPuzzleSolved,
  onRushScore,
  trapMastery = {},
  equippedOpeningId = null,
  onEquipOpening,
  onTryOpeningInNormalPlay,
  onOpenLearn,
  initialMode = 'practice',
}: PuzzlePageProps) {
  const daily = dailyPuzzle(progression.questDate);
  const firstUnsolvedIdx = useMemo(() => {
    if (!progression.questProgress['daily-puzzle']) return TACTICAL_PUZZLES.indexOf(daily);
    const idx = TACTICAL_PUZZLES.findIndex((p) => !progression.solvedPuzzles.includes(p.id));
    return idx >= 0 ? idx : 0;
  }, []);

  const initialOpening = useMemo(() => {
    if (!equippedOpeningId) return OPENING_LESSONS[0];
    return OPENING_LESSONS.find((o) => o.id === equippedOpeningId) ?? OPENING_LESSONS[0];
  }, [equippedOpeningId]);

  const [mode, setMode] = useState<PuzzleMode>(initialMode);
  const [diffFilter, setDiffFilter] = useState<DifficultyFilter>('All');
  const [puzzleIdx, setPuzzleIdx] = useState(firstUnsolvedIdx);
  const [packPage, setPackPage] = useState(() => Math.floor(firstUnsolvedIdx / PUZZLES_PER_PAGE));

  const inHandbook = mode === 'openings' || mode === 'mates';
  const [opening, setOpening] = useState(initialOpening);
  const [mate, setMate] = useState(MATE_LESSONS[0]);
  const [openingFilter, setOpeningFilter] = useState<OpeningFilter>('All');
  const [openingPage, setOpeningPage] = useState(() =>
    Math.floor(OPENING_LESSONS.indexOf(initialOpening) / PUZZLES_PER_PAGE),
  );
  const [drillMode, setDrillMode] = useState<DrillMode>('guided');
  const [masteredOpenings, setMasteredOpenings] = useState<string[]>(() => loadMasteredOpenings(accountId));
  const [lessonStepIdx, setLessonStepIdx] = useState(0);

  const lessons = mode === 'mates' ? MATE_LESSONS : OPENING_LESSONS;
  const activeLesson: Lesson = mode === 'mates' ? mate : opening;
  const handbookTitle = mode === 'mates' ? 'Checkmate Handbook' : 'Opening Handbook';
  const isMastered = (lesson: Lesson) => 'group' in lesson
    ? progression.solvedPuzzles.includes(`mate-${lesson.id}`)
    : masteredOpenings.includes(lesson.id) || progression.solvedPuzzles.includes(`opening-${lesson.id}`);
  const lessonSteps = useMemo(() => {
    const sim = lessonBoard(activeLesson);
    return activeLesson.steps.map((step) => {
      const moveNumber = sim.moveNumber();
      const { from, to, san, piece, color } = sim.move(step.uci);
      return { ...step, from, to, san, piece, color, moveNumber };
    });
  }, [activeLesson]);

  const filteredLessons = lessons.filter((item) => {
    if ('group' in item) return item.group === mate.group;
    if (openingFilter === 'White') return item.side === 'w';
    if (openingFilter === 'Black') return item.side === 'b';
    if (openingFilter === 'Gambits') return item.style === 'Gambit';
    if (openingFilter === 'Traps') return item.style === 'Trap';
    return true;
  });
  const lessonTotalPages = Math.max(1, Math.ceil(filteredLessons.length / PUZZLES_PER_PAGE));
  const lessonPage = mode === 'mates' ? 0 : Math.min(openingPage, lessonTotalPages - 1);
  const lessonStart = lessonPage * PUZZLES_PER_PAGE;
  const visibleLessons = mode === 'mates'
    ? filteredLessons
    : filteredLessons.slice(lessonStart, lessonStart + PUZZLES_PER_PAGE);

  // Puzzle Rush state (3m timer + 3 hearts + combo + personal best)
  const [rushActive, setRushActive] = useState(false);
  const [rushOver, setRushOver] = useState(false);
  const [rushOrder, setRushOrder] = useState<number[]>(() => buildRushOrder());
  const [rushStep, setRushStep] = useState(0);
  const [rushScore, setRushScore] = useState(0);
  const [rushCombo, setRushCombo] = useState(0);
  const [rushHearts, setRushHearts] = useState(RUSH_MAX_HEARTS);
  const [rushSeconds, setRushSeconds] = useState(RUSH_DURATION_SEC);
  const [rushNewBest, setRushNewBest] = useState(false);

  const puzzle = TACTICAL_PUZZLES[puzzleIdx];

  const filteredIndices = useMemo(() => {
    return TACTICAL_PUZZLES.map((p, idx) => ({ p, idx }))
      .filter(({ p }) => diffFilter === 'All' || p.difficulty === diffFilter)
      .map(({ idx }) => idx);
  }, [diffFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredIndices.length / PUZZLES_PER_PAGE));
  const safePage = Math.min(packPage, totalPages - 1);
  const pageStart = safePage * PUZZLES_PER_PAGE;
  const visibleIndices = filteredIndices.slice(pageStart, pageStart + PUZZLES_PER_PAGE);

  const chessRef = useRef<Chess>(new Chess(puzzle.fen));
  const [version, setVersion] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<LastMoveInfo | null>(null);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'solved'>('playing');
  const [wrongCount, setWrongCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const lessonComplete = status === 'solved';
  const currentStep = lessonSteps[lessonStepIdx];
  const revealStep = drillMode === 'guided' || showHint;
  const [shakeKey, setShakeKey] = useState(0);
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const replyTimerRef = useRef<number | null>(null);
  const rushDeadline = useRef(0);
  const rushId = useRef<string | null>(null);
  const rushStart = useRef(0);
  const rushAdvanceTimerRef = useRef<number | null>(null);

  const loadPuzzle = useCallback(
    (idx: number, syncPage = true) => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
      if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
      const target = TACTICAL_PUZZLES[idx];
      chessRef.current = new Chess(target.fen);
      setPuzzleIdx(idx);
      if (syncPage) {
        const posInFiltered = filteredIndices.indexOf(idx);
        if (posInFiltered >= 0) setPackPage(Math.floor(posInFiltered / PUZZLES_PER_PAGE));
      }
      setStepIdx(0);
      setSelectedSquare(null);
      setLastMove(null);
      setStatus('playing');
      setWrongCount(0);
      setShowHint(false);
      setShowSolution(false);
      setCheckmateFx(null);
      setVersion((v) => v + 1);
    },
    [filteredIndices],
  );

  const loadLesson = (target: Lesson, drill: DrillMode = drillMode) => {
    rushStart.current++;
    if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
    if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
    setRushActive(false);
    setRushOver(false);
    if ('group' in target) {
      setMode('mates');
      setMate(target);
    } else {
      setMode('openings');
      setOpening(target);
    }
    chessRef.current = lessonBoard(target);
    setDrillMode(drill);
    setLessonStepIdx(0);
    setSelectedSquare(null);
    setLastMove(null);
    setStatus('playing');
    setWrongCount(0);
    setShowHint(false);
    setShowSolution(false);
    setCheckmateFx(null);
    setVersion((v) => v + 1);
  };

  const nextLesson = () => {
    if (mode === 'mates') {
      loadLesson(MATE_LESSONS[(MATE_LESSONS.indexOf(mate) + 1) % MATE_LESSONS.length], 'guided');
      return;
    }
    const next = (filteredLessons.indexOf(opening) + 1) % filteredLessons.length;
    setOpeningPage(Math.floor(next / PUZZLES_PER_PAGE));
    loadLesson(filteredLessons[next], 'guided');
  };

  const finishRush = useCallback(
    (finalScore: number) => {
      if (!rushDeadline.current) return;
      rushDeadline.current = 0;
      if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
      setRushActive(false);
      setRushOver(true);
      if (finalScore > rushBest) {
        setRushNewBest(true);
        onRushScore?.(finalScore);
        soundEngine.playVictory(preferences.soundEnabled);
      } else {
        soundEngine.playDraw(preferences.soundEnabled);
      }
    },
    [preferences.soundEnabled, rushBest, onRushScore],
  );

  const startRush = useCallback(async () => {
    const start = ++rushStart.current;
    const requestedAt = Date.now();
    const attempt = accountId && await startServerRush();
    if (start !== rushStart.current) return;
    rushId.current = attempt ? attempt.id : null;
    const order = attempt ? attempt.order : buildRushOrder();
    setMode('rush');
    setRushOrder(order);
    setRushStep(0);
    setRushScore(0);
    setRushCombo(0);
    setRushHearts(RUSH_MAX_HEARTS);
    setRushSeconds(RUSH_DURATION_SEC);
    setRushNewBest(false);
    setRushOver(false);
    rushDeadline.current = attempt
      ? requestedAt + attempt.deadline - attempt.serverNow
      : Date.now() + RUSH_DURATION_SEC * 1000;
    setRushActive(true);
    loadPuzzle(order[0], false);
    soundEngine.playMatchFound(preferences.soundEnabled);
  }, [loadPuzzle, preferences.soundEnabled, accountId]);

  useEffect(() => {
    if (mode !== 'rush' || !rushActive || rushOver) return;
    const tick = () => {
      const next = remainingRushSeconds(rushDeadline.current, Date.now());
      if (next === rushSeconds) return;
      setRushSeconds(next);
      if (next === 0) finishRush(rushScore);
      else if (next <= 10) soundEngine.playLowTimeTick(preferences.soundEnabled, next <= 5);
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [mode, rushActive, rushOver, rushScore, rushSeconds, finishRush, preferences.soundEnabled]);

  useEffect(() => {
    if (initialMode === 'openings') {
      loadLesson(initialOpening, 'guided');
    }
    return () => {
      rushStart.current++;
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
      if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
    };
  }, []);

  const chess = chessRef.current;

  // The starting position determines who moves first, including Black-to-move mates.
  useEffect(() => {
    if (!inHandbook || !currentStep || currentStep.color === activeLesson.side) return;
    const timer = window.setTimeout(() => {
      const reply = chess.move(currentStep.uci);
      if (reply.captured) soundEngine.playCapture(preferences.soundEnabled);
      else soundEngine.playMove(preferences.soundEnabled);
      setLastMove({
        from: reply.from,
        to: reply.to,
        piece: reply.piece,
        color: reply.color,
        captured: reply.captured,
        ply: lessonStepIdx + 1,
      });
      setLessonStepIdx(lessonStepIdx + 1);
      setVersion((v) => v + 1);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [inHandbook, currentStep, activeLesson.side, chess, preferences.soundEnabled, lessonStepIdx]);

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
    if (!selectedSquare || status === 'solved' || (mode === 'rush' && rushOver)) return map;
    for (const m of chess.moves({ square: selectedSquare, verbose: true })) {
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
  }, [chess, selectedSquare, status, version, mode, rushOver]);

  const checkedKingSquare = useMemo(
    () => (chess.inCheck() ? findKingSquare(chess, chess.turn() as PieceColor) : null),
    [chess, version],
  );

  const solutionArrow = useMemo(() => {
    if (inHandbook) {
      if (!revealStep || currentStep?.color !== activeLesson.side) return null;
      return { from: currentStep.from, to: currentStep.to };
    }
    if (!showSolution || status === 'solved') return null;
    const uci = puzzle.line[stepIdx];
    if (!uci || uci.length < 4) return null;
    return { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square };
  }, [inHandbook, revealStep, currentStep, activeLesson.side, showSolution, status, puzzle.line, stepIdx]);

  const advanceRushNext = useCallback(
    (nextStepNum: number) => {
      const nextOrderIdx = nextStepNum % rushOrder.length;
      setRushStep(nextStepNum);
      loadPuzzle(rushOrder[nextOrderIdx], false);
    },
    [loadPuzzle, rushOrder],
  );

  const attemptMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (inHandbook) {
        if (!currentStep || chessRef.current.turn() !== activeLesson.side) return false;
        if (from !== currentStep.from || to !== currentStep.to) {
          soundEngine.playCheck(preferences.soundEnabled);
          setShakeKey((k) => k + 1);
          setSelectedSquare(null);
          setWrongCount((c) => c + 1);
          setStatus('wrong');
          return false;
        }
        const applied = chessRef.current.move(currentStep.uci);
        setSelectedSquare(null);
        setShowHint(false);
        setLastMove({
          from,
          to,
          piece: applied.piece,
          color: applied.color,
          captured: applied.captured,
          ply: lessonStepIdx + 1,
        });
        setLessonStepIdx(lessonStepIdx + 1);
        setVersion((v) => v + 1);

        if (lessonStepIdx + 1 < lessonSteps.length) {
          setStatus('playing');
          if (applied.captured) soundEngine.playCapture(preferences.soundEnabled);
          else soundEngine.playMove(preferences.soundEnabled);
          return true;
        }

        setStatus('solved');
        const { id } = activeLesson;
        const line = chessRef.current.history({ verbose: true }).map(move => move.lan);
        onPuzzleSolved(('group' in activeLesson ? 'mate-' : 'opening-') + id, line);
        if ('group' in activeLesson) {
          // Keep the final position visible so players can study the escape squares.
          soundEngine.playCheckmate(preferences.soundEnabled);
        } else {
          soundEngine.playMove(preferences.soundEnabled);
          if (!masteredOpenings.includes(id)) {
            const nextMastered = [...masteredOpenings, id];
            setMasteredOpenings(nextMastered);
            saveMasteredOpenings(nextMastered, accountId);
          }
        }
        return true;
      }

      if (status === 'solved' || (mode === 'rush' && (!rushActive || rushOver))) return false;
      if (mode === 'rush') {
        if (status === 'wrong') return false;
        if (Date.now() >= rushDeadline.current) {
          setRushSeconds(0);
          finishRush(rushScore);
          return false;
        }
      }
      const expectedUci = puzzle.line[stepIdx];
      if (!expectedUci) return false;

      const uci = from + to + expectedUci.slice(4);
      if (!solvesPuzzleStep(puzzle, stepIdx, chessRef.current, uci)) {
        soundEngine.playCheck(preferences.soundEnabled);
        setShakeKey((k) => k + 1);
        setSelectedSquare(null);
        setWrongCount((c) => c + 1);
        setStatus('wrong');

        if (mode === 'rush' && rushActive) {
          setRushCombo(0);
          if (rushId.current) onPuzzleSolved(puzzle.id, [], { id: rushId.current, step: rushStep });
          const nextHearts = rushHearts - 1;
          setRushHearts(nextHearts);
          if (nextHearts <= 0) {
            finishRush(rushScore);
          } else {
            rushAdvanceTimerRef.current = window.setTimeout(() => {
              advanceRushNext(rushStep + 1);
            }, 600);
          }
        }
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
      setShowSolution(false);
      setStatus('playing');
      setLastMove({
        from: applied.from as Square,
        to: applied.to as Square,
        piece: applied.piece as PieceType,
        color: applied.color as PieceColor,
        captured: applied.captured as PieceType | undefined,
        ply: stepIdx + 1,
      });
      setVersion((v) => v + 1);

      const nextStep = stepIdx + 1;
      if (nextStep >= puzzle.line.length) {
        setStatus('solved');
        if (chessRef.current.isCheckmate() && mode !== 'rush') {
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
            if (preferences.reducedFx) {
              soundEngine.playCheckmate(preferences.soundEnabled);
            }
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
          soundEngine.playMove(preferences.soundEnabled);
        }
        const line = chessRef.current.history({ verbose: true }).map(move => move.lan);
        if (mode !== 'rush') onPuzzleSolved(puzzle.id, line);
        else if (rushId.current) onPuzzleSolved(puzzle.id, line, { id: rushId.current, step: rushStep });

        if (mode === 'rush' && rushActive) {
          const nextScore = rushScore + 1;
          setRushScore(nextScore);
          setRushCombo((c) => c + 1);
          if (nextScore > rushBest) {
            setRushNewBest(true);
            onRushScore?.(nextScore);
          }
          rushAdvanceTimerRef.current = window.setTimeout(() => {
            advanceRushNext(rushStep + 1);
          }, 580);
        }
        return true;
      }

      if (applied.captured) soundEngine.playCapture(preferences.soundEnabled);
      else soundEngine.playMove(preferences.soundEnabled);

      const replyUci = puzzle.line[nextStep];
      setStepIdx(nextStep);
      replyTimerRef.current = window.setTimeout(() => {
        const rep = chessRef.current.move({
          from: replyUci.slice(0, 2) as Square,
          to: replyUci.slice(2, 4) as Square,
        });
        if (rep) {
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
        }
      }, 380);

      return true;
    },
    [
      accountId,
      onRushScore,
      activeLesson,
      currentStep,
      inHandbook,
      advanceRushNext,
      finishRush,
      masteredOpenings,
      mode,
      onPuzzleSolved,
      lessonStepIdx,
      lessonSteps.length,
      preferences.reducedFx,
      preferences.soundEnabled,
      puzzle,
      rushActive,
      rushBest,
      rushHearts,
      rushOver,
      rushScore,
      rushStep,
      status,
      stepIdx,
    ],
  );

  const selectSquare = useCallback(
    (square: Square) => {
      if (status === 'solved' || (mode === 'rush' && (!rushActive || rushOver))) return;
      if (selectedSquare && legalTargets.has(square)) {
        attemptMove(selectedSquare, square);
        return;
      }
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }
      const p = chessRef.current.get(square);
      if (p && p.color === chessRef.current.turn()) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [attemptMove, legalTargets, mode, rushActive, rushOver, selectedSquare, status],
  );

  const alreadySolved = progression.solvedPuzzles.includes(puzzle.id);
  const rushMinutes = Math.floor(rushSeconds / 60);
  const rushRemSec = rushSeconds % 60;

  function coachHeading() {
    if (lessonComplete) return mode === 'mates' ? 'Checkmate!' : '✓ Opening Mastered!';
    if (status === 'wrong') {
      return mode === 'mates' ? 'Try another move in this pattern.' : 'Not the book move — try again!';
    }
    if (currentStep.color !== activeLesson.side) return 'Opponent’s move';
    const progress = mode === 'mates'
      ? `Move ${Math.floor(lessonStepIdx / 2) + 1}/${Math.ceil(lessonSteps.length / 2)}`
      : `Step ${lessonStepIdx + 1}/${lessonSteps.length}`;
    if (!revealStep) return `${progress} · Play from memory`;
    const { piece, from, to, san } = currentStep;
    return `${progress} · ${PIECE_DISPLAY_NAMES[piece]} ${from} → ${to} (${san})`;
  }

  const title = inHandbook ? handbookTitle : 'Daily Tactical Puzzles';
  const description = mode === 'mates'
    ? mate.group === 'Traps'
      ? 'Play from move one. Each trap depends on a mistake by your opponent.'
      : 'Count only your moves. Your opponent’s replies play automatically.'
    : mode === 'openings'
      ? 'Learn classic White & Black openings move by move, then drill them from memory.'
      : 'Practice tactics, race the clock, or study openings and checkmates.';

  return (
    <main className="subpage" aria-label={title}>
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          <div className="dash-balances">
            <div className="subpage-tabs training-tabs" role="tablist" aria-label="Training mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'practice'}
                aria-pressed={mode === 'practice'}
                className="dash-chip mode-tab"
                onClick={() => {
                  rushStart.current++;
                  setMode('practice');
                  setRushActive(false);
                  setRushOver(false);
                  loadPuzzle(puzzleIdx, false);
                }}
              >
                Practice
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'rush'}
                aria-pressed={mode === 'rush'}
                className="dash-chip mode-tab"
                onClick={() => {
                  if (mode !== 'rush') startRush();
                }}
              >
                <Flame />
                Puzzle Rush
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'openings'}
                aria-pressed={mode === 'openings'}
                className="dash-chip mode-tab"
                onClick={() => loadLesson(opening)}
              >
                <BookOpen />
                Openings
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'mates'}
                aria-pressed={mode === 'mates'}
                className="dash-chip mode-tab"
                onClick={() => loadLesson(mate)}
              >
                <Crown />
                Checkmates
              </button>
            </div>
            <span className="hud-pill streak">
              <WinStreakFlameIcon value={progression.puzzleStreak} />
              {inHandbook
                ? `${lessons.filter(isMastered).length}/${lessons.length} Mastered`
                : mode === 'rush'
                  ? `Best ${rushBest}`
                  : `${progression.puzzleStreak} streak`}
            </span>
          </div>
        </header>

        <div className="puzzle-layout">
          <div className="puzzle-board-col">
            <ChessBoard
              boardPieces={boardPieces}
              turn={chess.turn() as PieceColor}
              orientation={inHandbook ? activeLesson.side : puzzle.orientation}
              pieceSet={preferences.pieceSet}
              boardTheme={preferences.boardTheme}
              trailFx={preferences.trailFx}
              selectedSquare={
                !inHandbook && showHint && !selectedSquare
                  ? puzzle.hintSquare
                  : selectedSquare
              }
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
              reducedFx={preferences.reducedFx}
              disabled={
                inHandbook
                  ? lessonComplete || chess.turn() !== activeLesson.side
                  : status === 'solved' || (mode === 'rush' && (!rushActive || rushOver))
              }
              allowedColors={[inHandbook ? activeLesson.side : puzzle.orientation]}
              onSelectSquare={selectSquare}
              onAttemptMove={attemptMove}
              onConfirmPromotion={() => {}}
              onCancelPromotion={() => {}}
              onClearSelection={() => setSelectedSquare(null)}
            />
          </div>

          <div className="puzzle-side-col">
            {inHandbook ? (
              <>
                <section className="dash-card opening-lesson-card" aria-label="Active handbook lesson">
                  {mode === 'mates' && (
                    <div className="puzzle-filter-row" role="group" aria-label="Checkmate lessons">
                      {MATE_GROUPS.map((group) => (
                        <button
                          key={group}
                          type="button"
                          className="puzzle-filter-chip"
                          aria-pressed={mate.group === group}
                          onClick={() => {
                            const first = MATE_LESSONS.find((item) => item.group === group);
                            if (first && group !== mate.group) loadLesson(first);
                          }}
                        >
                          {group}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="dash-card-head">
                    <div className="dash-quests-title inline-flex items-baseline gap-2">
                      <h2>{activeLesson.name}</h2>
                      {'eco' in activeLesson && <small>{activeLesson.eco}</small>}
                    </div>
                    <span className="dash-ready-pill">
                      {lessonLabel(activeLesson)}
                      {mode === 'openings' && (trapMastery[activeLesson.id] ?? 0) > 0
                        ? ` · Sprung ${trapMastery[activeLesson.id]}×`
                        : ''}
                    </span>
                  </div>

                  {/* Guided vs Memory Drill Mode Switch */}
                  <div className="opening-mode-toggle" role="group" aria-label="Learning mode">
                    <button
                      type="button"
                      className="puzzle-filter-chip"
                      aria-pressed={drillMode === 'guided'}
                      onClick={() => loadLesson(activeLesson, 'guided')}
                    >
                      <BookOpen /> Guided (Arrows)
                    </button>
                    <button
                      type="button"
                      className="puzzle-filter-chip"
                      aria-pressed={drillMode === 'drill'}
                      onClick={() => loadLesson(activeLesson, 'drill')}
                    >
                      <GraduationCap /> Memory Drill
                    </button>
                  </div>

                  <p className="puzzle-prompt">{activeLesson.summary}</p>

                  {/* Visual Lesson Line Strip showing each move's piece + SAN */}
                  <div className="opening-move-strip" aria-label="Lesson move sequence">
                    {lessonSteps.map((step, idx) => {
                      const isDone = lessonComplete || idx < lessonStepIdx;
                      const isCurrent = !lessonComplete && idx === lessonStepIdx;
                      const revealPill =
                        isDone ||
                        drillMode === 'guided' ||
                        (isCurrent && showHint);
                      return (
                        <span
                          key={`${activeLesson.id}-${idx}`}
                          className={
                            'opening-step-pill' +
                            (isDone ? ' done' : isCurrent ? ' current' : ' upcoming')
                          }
                          title={
                            revealPill
                              ? `${step.moveNumber}${step.color === 'w' ? '.' : '...'} ${step.san} · ${step.note}`
                              : `Step ${idx + 1} (Memory Drill)`
                          }
                        >
                          {(step.color === 'w' || idx === 0) && (
                            <em className="opening-step-num">{step.moveNumber}{step.color === 'w' ? '.' : '…'}</em>
                          )}
                          {revealPill ? (
                            <>
                              <img
                                className="opening-step-piece"
                                src={getPieceAssetPath(step.color, step.piece, preferences.pieceSet)}
                                alt={PIECE_DISPLAY_NAMES[step.piece]}
                                draggable={false}
                              />
                              <b>{step.san}</b>
                            </>
                          ) : (
                            <b className="opening-step-hidden">?</b>
                          )}
                        </span>
                      );
                    })}
                  </div>

                  {/* Live Move-by-Move Coach Explanation with Active Piece Medallion */}
                  <div
                    className={
                      'opening-coach-note' +
                      (lessonComplete ? ' solved' : status === 'wrong' ? ' wrong' : '')
                    }
                    role="status"
                  >
                    <div className="opening-coach-head">
                      <span className="opening-coach-piece" aria-hidden="true">
                        {lessonComplete ? (
                          <img
                            src={getPieceAssetPath(activeLesson.side, 'k', preferences.pieceSet)}
                            alt=""
                            draggable={false}
                          />
                        ) : currentStep && revealStep ? (
                          <img
                            src={getPieceAssetPath(
                              currentStep.color,
                              currentStep.piece,
                              preferences.pieceSet,
                            )}
                            alt=""
                            draggable={false}
                          />
                        ) : (
                          <span className="opening-coach-q">?</span>
                        )}
                      </span>
                      <div className="opening-coach-text">
                        <b>{coachHeading()}</b>
                        <span>
                          {lessonComplete
                            ? activeLesson.keyIdea
                            : revealStep || currentStep.color !== activeLesson.side
                              ? currentStep.note
                              : mode === 'mates' ? 'Find the next move without arrows.' : activeLesson.keyIdea}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="puzzle-actions">
                    {lessonComplete ? (
                      drillMode === 'guided' ? (
                        <button
                          type="button"
                          className="primary"
                          onClick={() => loadLesson(activeLesson, 'drill')}
                        >
                          <GraduationCap />
                          Drill from Memory
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="primary"
                          onClick={nextLesson}
                        >
                          {mode === 'mates' ? 'Next Pattern' : 'Next Opening'}
                          <ArrowRight />
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        className="soft"
                        onClick={() => setShowHint(true)}
                        disabled={drillMode === 'guided' || currentStep?.color !== activeLesson.side}
                      >
                        <Lightbulb />
                        {drillMode === 'guided' ? 'Arrow Shown' : 'Show Move'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="soft"
                      onClick={() => loadLesson(activeLesson, drillMode)}
                    >
                      <RotateCcw />
                      Restart Line
                    </button>
                  </div>

                  {/* Equip Trap / Opening for Normal Play (Strictly Disabled in Rated) */}
                  {mode === 'openings' && 'eco' in activeLesson && (onEquipOpening || onTryOpeningInNormalPlay) && (
                    <div className="opening-equip-bar">
                      <div className="opening-equip-meta">
                        <span>
                          {equippedOpeningId === activeLesson.id
                            ? 'Equipped for Normal Play · Disabled in Rated games'
                            : 'Equip to practice this opening in Normal Play · Off in Rated'}
                        </span>
                      </div>
                      <div className="puzzle-actions">
                        {onEquipOpening && (
                          <button
                            type="button"
                            className={
                              equippedOpeningId === activeLesson.id
                                ? 'soft opening-equipped-btn'
                                : 'soft'
                            }
                            onClick={() =>
                              onEquipOpening(
                                equippedOpeningId === activeLesson.id ? null : activeLesson.id,
                              )
                            }
                          >
                            {equippedOpeningId === activeLesson.id ? (
                              <>
                                <Check /> Equipped
                              </>
                            ) : (
                              <>Equip {activeLesson.style === 'Trap' ? 'Trap' : 'Line'}</>
                            )}
                          </button>
                        )}
                        {onTryOpeningInNormalPlay && (
                          <button
                            type="button"
                            className="primary"
                            onClick={() => onTryOpeningInNormalPlay(activeLesson.id)}
                          >
                            <Swords />
                            Try in Normal Play
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                <section className="dash-card">
                  <div className="dash-card-head">
                    <h2>{mode === 'mates' ? mate.group === 'Traps' ? 'Opening Traps' : mate.group : handbookTitle}</h2>
                    <small>
                      {lessonStart + 1}–
                      {lessonStart + visibleLessons.length}{' '}
                      of {filteredLessons.length}
                    </small>
                  </div>

                  {mode === 'openings' && (
                    <div className="puzzle-filter-row five" role="tablist" aria-label="Filter openings">
                      {OPENING_FILTERS.map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={openingFilter === tab}
                          aria-pressed={openingFilter === tab}
                          className="puzzle-filter-chip"
                          onClick={() => {
                            setOpeningFilter(tab);
                            setOpeningPage(0);
                          }}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="puzzle-pack-list">
                    {visibleLessons.map((item) => {
                      const mastered = isMastered(item);
                      const isEquipped = 'eco' in item && equippedOpeningId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={
                            'puzzle-pack-btn' +
                            (item === activeLesson ? ' active' : '') +
                            (isEquipped ? ' equipped' : '')
                          }
                          aria-pressed={item === activeLesson}
                          onClick={() => loadLesson(item)}
                        >
                          <span className="opening-list-item-main">
                            <img
                              className="opening-list-piece"
                              src={getPieceAssetPath(item.side, 'group' in item ? 'k' : 'n', preferences.pieceSet)}
                              alt={item.side === 'w' ? 'White' : 'Black'}
                              draggable={false}
                            />
                            <span>
                              <b>
                                {item.name}{' '}
                                {'eco' in item && <em className="opening-eco-mini">{item.eco}</em>}
                                {'style' in item && item.style === 'Trap' && (
                                  <em className="opening-trap-mini">TRAP</em>
                                )}
                              </b>
                              <small>{lessonLabel(item)}</small>
                            </span>
                          </span>
                          {isEquipped ? (
                            <span className="opening-equipped-tag">Equipped</span>
                          ) : mastered ? (
                            <Check className="solved-check" aria-label="Mastered" />
                          ) : 'eco' in item ? (
                            <small>{item.steps.length} plies</small>
                          ) : item.group === 'Traps' ? (
                            <small>{Math.ceil(item.steps.length / 2)} moves</small>
                          ) : (
                            <ChevronRight />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {mode === 'openings' && lessonTotalPages > 1 && (
                    <nav className="arcade-pager" aria-label="Opening handbook pages">
                      <button
                        type="button"
                        className="pager-btn"
                        disabled={lessonPage <= 0}
                        onClick={() => setOpeningPage((p) => Math.max(0, p - 1))}
                        aria-label="Previous opening page"
                      >
                        <ChevronLeft />
                        Prev
                      </button>
                      <div className="pager-dots" aria-live="polite">
                        {Array.from({ length: lessonTotalPages }, (_, i) => (
                          <button
                            key={i}
                            type="button"
                            className={'pager-dot' + (i === lessonPage ? ' active' : '')}
                            aria-label={`Page ${i + 1}`}
                            aria-current={i === lessonPage ? 'page' : undefined}
                            onClick={() => setOpeningPage(i)}
                          >
                            {i + 1}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="pager-btn"
                        disabled={lessonPage >= lessonTotalPages - 1}
                        onClick={() =>
                          setOpeningPage((p) => Math.min(lessonTotalPages - 1, p + 1))
                        }
                        aria-label="Next opening page"
                      >
                        Next
                        <ChevronRight />
                      </button>
                    </nav>
                  )}
                </section>
              </>
            ) : mode === 'rush' ? (
              <section className="dash-card rush-card" aria-label="Puzzle Rush HUD">
                <div className="dash-card-head">
                  <h2>
                    <Flame /> Puzzle Rush · {rushId.current ? '3 Min' : 'Private practice'}
                  </h2>
                  <span className={'rush-timer' + (rushSeconds <= 15 ? ' danger' : '')}>
                    <Timer />
                    {rushMinutes}:{String(rushRemSec).padStart(2, '0')}
                  </span>
                </div>

                <div className="rush-hud">
                  <div className="rush-score-box">
                    <span>Score</span>
                    <strong>{rushScore}</strong>
                    {rushCombo >= 2 && <small className="rush-combo">🔥 x{rushCombo}</small>}
                  </div>
                  <div className="rush-hearts" aria-label={`${rushHearts} of 3 hearts left`}>
                    {Array.from({ length: RUSH_MAX_HEARTS }, (_, i) => (
                      <Heart
                        key={i}
                        className={i < rushHearts ? 'heart-live' : 'heart-lost'}
                      />
                    ))}
                  </div>
                  <div className="rush-score-box">
                    <span>Best</span>
                    <strong>
                      <Trophy /> {rushBest}
                    </strong>
                  </div>
                </div>

                {rushOver ? (
                  <div className="rush-summary" role="status">
                    <h3>{rushNewBest ? '🏆 New Personal Best!' : 'Rush Complete!'}</h3>
                    <p>
                      You solved <b>{rushScore}</b> {rushScore === 1 ? 'tactic' : 'tactics'} before
                      {rushHearts <= 0 ? ' running out of hearts.' : ' time expired.'}
                    </p>
                    <div className="puzzle-actions">
                      <button type="button" className="primary" onClick={startRush}>
                        <RotateCcw /> Play Rush Again
                      </button>
                      <button
                        type="button"
                        className="soft"
                        onClick={() => {
                          rushStart.current++;
                          setMode('practice');
                          setRushOver(false);
                        }}
                      >
                        Practice Pack
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="puzzle-prompt">
                      <b>{puzzle.title}</b> — {puzzle.prompt}
                    </p>
                    {status === 'wrong' && (
                      <p className="puzzle-feedback wrong" role="alert">
                        Strike! -1 Heart · Loading next tactic…
                      </p>
                    )}
                    {status === 'solved' && (
                      <p className="puzzle-feedback solved" role="status">
                        <Check /> +1 Point! Next tactic incoming…
                      </p>
                    )}
                    <button type="button" className="soft" onClick={startRush}>
                      <RotateCcw /> Restart Rush
                    </button>
                  </>
                )}
              </section>
            ) : (
              <>
                <section className="dash-card">
                  <div className="dash-card-head">
                    <h2>{puzzle === daily ? 'Daily · ' : ''}{puzzle.title}</h2>
                    <span className="dash-ready-pill">{puzzle.theme}</span>
                  </div>

                  {/* King Simon Mini-Coach Strip */}
                  <div className="mb-2.5 flex items-center gap-2.5 rounded-2xl border-2 border-sand bg-surface-2 px-3 py-2">
                    <img
                      src={
                        preferences.reducedFx
                          ? '/king/portrait.webp'
                          : status === 'solved'
                            ? '/king/laugh.webp'
                            : status === 'wrong'
                              ? '/king/check.webp'
                              : '/king/portrait.webp'
                      }
                      alt="King Simon"
                      draggable={false}
                      className="size-10 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[10px] font-extrabold tracking-wider text-muted uppercase">
                        King Simon’s Tip
                      </div>
                      <p className="m-0 text-xs leading-snug font-bold text-ink">
                        {status === 'solved'
                          ? 'Spot-on tactic! Ready for the next puzzle?'
                          : status === 'wrong'
                            ? `Look closer around ${puzzle.hintSquare.toUpperCase()} — checks and captures first!`
                            : puzzle.prompt}
                      </p>
                    </div>
                  </div>

                  <div className="quest-rewards-row">
                    {alreadySolved || !accountId || status === 'solved' ? (
                      <span className="quest-reward-chip">{status === 'solved' ? 'Solved' : 'Practice'}</span>
                    ) : (
                      <>
                        <span className="quest-reward-chip">+{puzzle.xpReward} XP</span>
                        <span className="quest-reward-chip"><DiamondIcon />+{puzzle.diamondReward}</span>
                      </>
                    )}
                    <span className="quest-reward-chip">{puzzle.difficulty}</span>
                  </div>

                  {status === 'wrong' && (
                    <p className="puzzle-feedback wrong" role="alert">
                      Not quite — try a sharper tactical move!
                    </p>
                  )}
                  {status === 'solved' && (
                    <p className="puzzle-feedback solved" role="status">
                      <Check /> Brilliant! Puzzle solved!
                    </p>
                  )}

                  <div className="puzzle-actions">
                    {status === 'solved' ? (
                      <button
                        type="button"
                        className="primary"
                        onClick={() => loadPuzzle((puzzleIdx + 1) % TACTICAL_PUZZLES.length)}
                      >
                        Next Puzzle
                        <ArrowRight />
                      </button>
                    ) : wrongCount >= 1 && !showSolution ? (
                      <button
                        type="button"
                        className="soft"
                        onClick={() => {
                          setShowSolution(true);
                          setShowHint(true);
                        }}
                      >
                        <Eye />
                        Show Solution
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="soft"
                        onClick={() => {
                          setShowHint(true);
                          setSelectedSquare(puzzle.hintSquare);
                        }}
                      >
                        <Lightbulb />
                        Hint
                      </button>
                    )}
                    <button type="button" className="soft" onClick={() => loadPuzzle(puzzleIdx)}>
                      <RotateCcw />
                      Retry
                    </button>
                  </div>
                </section>

                <section className="dash-card">
                  <div className="dash-card-head">
                    <h2>Puzzle Pack</h2>
                    <small>
                      {filteredIndices.length === 0
                        ? '0'
                        : `${pageStart + 1}–${Math.min(pageStart + PUZZLES_PER_PAGE, filteredIndices.length)} of ${filteredIndices.length}`}
                    </small>
                  </div>

                  <div className="puzzle-filter-row" role="tablist" aria-label="Filter difficulty">
                    {(['All', 'Warmup', 'Tactical', 'Master'] as const).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        role="tab"
                        aria-selected={diffFilter === tier}
                        aria-pressed={diffFilter === tier}
                        className="puzzle-filter-chip"
                        onClick={() => {
                          setDiffFilter(tier);
                          setPackPage(0);
                        }}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>

                  <div className="puzzle-pack-list">
                    {visibleIndices.map((idx) => {
                      const item = TACTICAL_PUZZLES[idx];
                      const done = progression.solvedPuzzles.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={'puzzle-pack-btn' + (idx === puzzleIdx ? ' active' : '')}
                          onClick={() => loadPuzzle(idx)}
                        >
                          <span>
                            <b>{item === daily ? 'Daily · ' : ''}{item.title}</b>
                            <small>{item.theme}</small>
                          </span>
                          {done ? (
                            <Check className="solved-check" />
                          ) : (
                            <small>{item.difficulty}</small>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {totalPages > 1 && (
                    <nav className="arcade-pager" aria-label="Puzzle pack pages">
                      <button
                        type="button"
                        className="pager-btn"
                        disabled={safePage <= 0}
                        onClick={() => setPackPage((p) => Math.max(0, p - 1))}
                        aria-label="Previous puzzle page"
                      >
                        <ChevronLeft />
                        Prev
                      </button>
                      <div className="pager-dots" aria-live="polite">
                        {Array.from({ length: totalPages }, (_, i) => (
                          <button
                            key={i}
                            type="button"
                            className={'pager-dot' + (i === safePage ? ' active' : '')}
                            aria-label={`Page ${i + 1}`}
                            aria-current={i === safePage ? 'page' : undefined}
                            onClick={() => setPackPage(i)}
                          >
                            {i + 1}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="pager-btn"
                        disabled={safePage >= totalPages - 1}
                        onClick={() => setPackPage((p) => Math.min(totalPages - 1, p + 1))}
                        aria-label="Next puzzle page"
                      >
                        Next
                        <ChevronRight />
                      </button>
                    </nav>
                  )}
                </section>

                {onOpenLearn && (
                  <button
                    type="button"
                    onClick={onOpenLearn}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-cobalt bg-cobalt-tint px-4 py-3 text-left text-ink shadow-lip-cobalt-sm transition-transform hover:brightness-[0.98] active:translate-y-0.5 active:shadow-none"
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
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
