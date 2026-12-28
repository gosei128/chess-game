import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  BookOpen,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  GraduationCap,
  Heart,
  Lightbulb,
  RotateCcw,
  Sparkles,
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
import { TACTICAL_PUZZLES, type TacticalPuzzle } from '../../lib/puzzles';
import {
  OPENING_LESSONS,
  loadMasteredOpenings,
  saveMasteredOpenings,
  type OpeningLesson,
} from '../../lib/openingLessons';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard, type CheckmateFxState } from '../board/ChessBoard';
import { GoldCoinIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';

interface PuzzlePageProps {
  preferences: UserPreferences;
  progression: ProgressionState;
  onPuzzleSolved: (puzzleId: string, xp: number, coins: number) => void;
}

type PuzzleMode = 'practice' | 'rush' | 'openings';
type DifficultyFilter = 'All' | TacticalPuzzle['difficulty'];
type OpeningFilter = 'All' | 'White' | 'Black' | 'Gambits';
type OpeningDrillMode = 'guided' | 'drill';

const PUZZLES_PER_PAGE = 4;
const RUSH_DURATION_SEC = 180;
const RUSH_MAX_HEARTS = 3;
const RUSH_BEST_KEY = 'arcade-chess:puzzle-rush-best:v1';

function loadRushBest(): number {
  try {
    const raw = window.localStorage.getItem(RUSH_BEST_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function saveRushBest(score: number): void {
  try {
    window.localStorage.setItem(RUSH_BEST_KEY, String(score));
  } catch {
    // Ignore storage errors
  }
}

function buildRushOrder(): number[] {
  const rank = (d: TacticalPuzzle['difficulty']) =>
    d === 'Warmup' ? 0 : d === 'Tactical' ? 1 : 2;
  return TACTICAL_PUZZLES.map((p, idx) => ({ idx, r: rank(p.difficulty), jitter: Math.random() }))
    .sort((a, b) => a.r - b.r || a.jitter - b.jitter)
    .map((x) => x.idx);
}

export function PuzzlePage({ preferences, progression, onPuzzleSolved }: PuzzlePageProps) {
  const firstUnsolvedIdx = useMemo(() => {
    const idx = TACTICAL_PUZZLES.findIndex((p) => !progression.solvedPuzzles.includes(p.id));
    return idx >= 0 ? idx : 0;
  }, []);

  const [mode, setMode] = useState<PuzzleMode>('practice');
  const [diffFilter, setDiffFilter] = useState<DifficultyFilter>('All');
  const [puzzleIdx, setPuzzleIdx] = useState(firstUnsolvedIdx);
  const [packPage, setPackPage] = useState(() => Math.floor(firstUnsolvedIdx / PUZZLES_PER_PAGE));

  // Interactive Opening Handbook & Drill Trainer state
  const [openingIdx, setOpeningIdx] = useState(0);
  const [openingFilter, setOpeningFilter] = useState<OpeningFilter>('All');
  const [openingPage, setOpeningPage] = useState(0);
  const [openingDrillMode, setOpeningDrillMode] = useState<OpeningDrillMode>('guided');
  const [masteredOpenings, setMasteredOpenings] = useState<string[]>(loadMasteredOpenings);
  const [openingStepIdx, setOpeningStepIdx] = useState(0);
  const [openingNote, setOpeningNote] = useState<string>('');
  const [openingComplete, setOpeningComplete] = useState(false);

  const activeOpening: OpeningLesson = OPENING_LESSONS[openingIdx];
  const openingStepsMeta = useMemo(() => {
    const sim = new Chess();
    return activeOpening.steps.map((step, idx) => {
      const from = step.uci.slice(0, 2) as Square;
      const to = step.uci.slice(2, 4) as Square;
      const promo = step.uci[4] as 'q' | 'r' | 'b' | 'n' | undefined;
      const moved = sim.move({ from, to, promotion: promo });
      return {
        ...step,
        from,
        to,
        san: moved?.san ?? step.uci,
        piece: (moved?.piece ?? 'p') as PieceType,
        color: (moved?.color ?? (idx % 2 === 0 ? 'w' : 'b')) as PieceColor,
        captured: moved?.captured as PieceType | undefined,
        moveNumber: Math.floor(idx / 2) + 1,
      };
    });
  }, [activeOpening]);
  const filteredOpeningIndices = useMemo(() => {
    return OPENING_LESSONS.map((o, idx) => ({ o, idx }))
      .filter(({ o }) => {
        if (openingFilter === 'White') return o.side === 'w';
        if (openingFilter === 'Black') return o.side === 'b';
        if (openingFilter === 'Gambits') return o.style === 'Gambit';
        return true;
      })
      .map(({ idx }) => idx);
  }, [openingFilter]);
  const openingTotalPages = Math.max(1, Math.ceil(filteredOpeningIndices.length / PUZZLES_PER_PAGE));
  const safeOpeningPage = Math.min(openingPage, openingTotalPages - 1);
  const openingPageStart = safeOpeningPage * PUZZLES_PER_PAGE;
  const visibleOpeningIndices = filteredOpeningIndices.slice(
    openingPageStart,
    openingPageStart + PUZZLES_PER_PAGE,
  );

  // Puzzle Rush state (3m timer + 3 hearts + combo + personal best)
  const [rushActive, setRushActive] = useState(false);
  const [rushOver, setRushOver] = useState(false);
  const [rushOrder, setRushOrder] = useState<number[]>(() => buildRushOrder());
  const [rushStep, setRushStep] = useState(0);
  const [rushScore, setRushScore] = useState(0);
  const [rushCombo, setRushCombo] = useState(0);
  const [rushHearts, setRushHearts] = useState(RUSH_MAX_HEARTS);
  const [rushSeconds, setRushSeconds] = useState(RUSH_DURATION_SEC);
  const [rushBest, setRushBest] = useState(loadRushBest);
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
  const currentOpeningStep = !openingComplete ? openingStepsMeta[openingStepIdx] ?? null : null;
  const revealCurrentOpeningPiece =
    openingComplete || openingDrillMode === 'guided' || showHint || showSolution;
  const [pov3d, setPov3d] = useState(true);
  const [shakeKey, setShakeKey] = useState(0);
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const replyTimerRef = useRef<number | null>(null);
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

  const loadOpening = useCallback(
    (idx: number, drill: OpeningDrillMode = openingDrillMode) => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
      if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
      const target = OPENING_LESSONS[idx];
      chessRef.current = new Chess();
      setOpeningIdx(idx);
      setOpeningDrillMode(drill);
      setOpeningStepIdx(0);
      setOpeningComplete(false);
      setSelectedSquare(null);
      setLastMove(null);
      setStatus('playing');
      setWrongCount(0);
      setShowHint(false);
      setShowSolution(false);
      setCheckmateFx(null);
      setVersion((v) => v + 1);

      // If this is a Black repertoire opening, auto-play White's Move 1!
      if (target.side === 'b' && target.steps.length > 0) {
        const first = target.steps[0];
        setOpeningNote(first.note);
        replyTimerRef.current = window.setTimeout(() => {
          const rep = chessRef.current.move({
            from: first.uci.slice(0, 2) as Square,
            to: first.uci.slice(2, 4) as Square,
          });
          if (rep) {
            soundEngine.playMove(preferences.soundEnabled);
            setLastMove({
              from: rep.from as Square,
              to: rep.to as Square,
              piece: rep.piece as PieceType,
              color: rep.color as PieceColor,
              captured: rep.captured as PieceType | undefined,
              ply: 1,
            });
            setOpeningStepIdx(1);
            setOpeningNote(target.steps[1]?.note ?? target.keyIdea);
            setVersion((v) => v + 1);
          }
        }, 360);
      } else {
        setOpeningNote(target.steps[0]?.note ?? target.keyIdea);
      }
    },
    [openingDrillMode, preferences.soundEnabled],
  );

  const finishRush = useCallback(
    (finalScore: number) => {
      setRushActive(false);
      setRushOver(true);
      if (finalScore > rushBest) {
        setRushBest(finalScore);
        setRushNewBest(true);
        saveRushBest(finalScore);
        soundEngine.playVictory(preferences.soundEnabled);
      } else {
        soundEngine.playDraw(preferences.soundEnabled);
      }
    },
    [preferences.soundEnabled, rushBest],
  );

  const startRush = useCallback(() => {
    const order = buildRushOrder();
    setMode('rush');
    setRushOrder(order);
    setRushStep(0);
    setRushScore(0);
    setRushCombo(0);
    setRushHearts(RUSH_MAX_HEARTS);
    setRushSeconds(RUSH_DURATION_SEC);
    setRushNewBest(false);
    setRushOver(false);
    setRushActive(true);
    loadPuzzle(order[0], false);
    soundEngine.playMatchFound(preferences.soundEnabled);
  }, [loadPuzzle, preferences.soundEnabled]);

  useEffect(() => {
    if (mode !== 'rush' || !rushActive || rushOver) return;
    const id = window.setInterval(() => {
      setRushSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          finishRush(rushScore);
          return 0;
        }
        if (prev <= 11) {
          soundEngine.playLowTimeTick(preferences.soundEnabled, prev <= 6);
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [mode, rushActive, rushOver, rushScore, finishRush, preferences.soundEnabled]);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
      if (rushAdvanceTimerRef.current) window.clearTimeout(rushAdvanceTimerRef.current);
    };
  }, []);

  const chess = chessRef.current;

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
    if (mode === 'openings') {
      if (openingComplete) return null;
      const shouldShow = openingDrillMode === 'guided' || showHint || showSolution;
      if (!shouldShow) return null;
      const step = activeOpening.steps[openingStepIdx];
      if (!step || chessRef.current.turn() !== activeOpening.side) return null;
      return { from: step.uci.slice(0, 2) as Square, to: step.uci.slice(2, 4) as Square };
    }
    if (!showSolution || status === 'solved') return null;
    const uci = puzzle.line[stepIdx];
    if (!uci || uci.length < 4) return null;
    return { from: uci.slice(0, 2) as Square, to: uci.slice(2, 4) as Square };
  }, [
    mode,
    openingComplete,
    openingDrillMode,
    showHint,
    showSolution,
    activeOpening,
    openingStepIdx,
    status,
    puzzle.line,
    stepIdx,
    version,
  ]);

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
      if (mode === 'openings') {
        if (openingComplete) return false;
        const expected = activeOpening.steps[openingStepIdx];
        if (!expected) return false;
        if (from + to !== expected.uci.slice(0, 4)) {
          soundEngine.playCheck(preferences.soundEnabled);
          setShakeKey((k) => k + 1);
          setSelectedSquare(null);
          setWrongCount((c) => c + 1);
          setStatus('wrong');
          return false;
        }
        const applied = chessRef.current.move({
          from,
          to,
          promotion: (expected.uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q',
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
          ply: openingStepIdx + 1,
        });
        if (applied.captured) soundEngine.playCapture(preferences.soundEnabled);
        else soundEngine.playMove(preferences.soundEnabled);

        const nextStep = openingStepIdx + 1;
        setOpeningStepIdx(nextStep);
        setVersion((v) => v + 1);

        const finishOpeningLine = () => {
          setOpeningComplete(true);
          setStatus('solved');
          setOpeningNote(`Line complete! ${activeOpening.keyIdea}`);
          soundEngine.playCoinReward(preferences.soundEnabled);
          if (!masteredOpenings.includes(activeOpening.id)) {
            const nextMastered = [...masteredOpenings, activeOpening.id];
            setMasteredOpenings(nextMastered);
            saveMasteredOpenings(nextMastered);
            onPuzzleSolved(`opening-${activeOpening.id}`, activeOpening.xpReward, activeOpening.coinsReward);
          }
        };

        if (nextStep >= activeOpening.steps.length) {
          finishOpeningLine();
          return true;
        }

        const oppStep = activeOpening.steps[nextStep];
        setOpeningNote(oppStep.note);
        replyTimerRef.current = window.setTimeout(() => {
          const rep = chessRef.current.move({
            from: oppStep.uci.slice(0, 2) as Square,
            to: oppStep.uci.slice(2, 4) as Square,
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
            const afterOpp = nextStep + 1;
            setOpeningStepIdx(afterOpp);
            setVersion((v) => v + 1);
            if (afterOpp >= activeOpening.steps.length) {
              finishOpeningLine();
            } else {
              setOpeningNote(activeOpening.steps[afterOpp].note);
            }
          }
        }, 400);
        return true;
      }

      if (status === 'solved' || (mode === 'rush' && (!rushActive || rushOver))) return false;
      const expectedUci = puzzle.line[stepIdx];
      if (!expectedUci) return false;

      const uci = from + to;
      if (uci !== expectedUci.slice(0, 4)) {
        soundEngine.playCheck(preferences.soundEnabled);
        setShakeKey((k) => k + 1);
        setSelectedSquare(null);
        setWrongCount((c) => c + 1);
        setStatus('wrong');

        if (mode === 'rush' && rushActive) {
          setRushCombo(0);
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
          soundEngine.playCoinReward(preferences.soundEnabled);
        }
        onPuzzleSolved(puzzle.id, puzzle.xpReward, puzzle.coinsReward);

        if (mode === 'rush' && rushActive) {
          const nextScore = rushScore + 1;
          setRushScore(nextScore);
          setRushCombo((c) => c + 1);
          if (nextScore > rushBest) {
            setRushBest(nextScore);
            setRushNewBest(true);
            saveRushBest(nextScore);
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
      activeOpening,
      advanceRushNext,
      finishRush,
      masteredOpenings,
      mode,
      onPuzzleSolved,
      openingComplete,
      openingStepIdx,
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

  return (
    <main className="subpage" aria-label="Daily Tactical Puzzles">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>{mode === 'openings' ? 'Opening Handbook' : 'Daily Tactical Puzzles'}</h1>
            <p>
              {mode === 'openings'
                ? 'Learn classic White & Black openings move by move, then drill them from memory.'
                : 'Sharpen your tactics in Practice Pack, race in Puzzle Rush, or study Openings.'}
            </p>
          </div>
          <div className="dash-balances">
            <div className="subpage-tabs" role="tablist" aria-label="Training mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'practice'}
                aria-pressed={mode === 'practice'}
                className="dash-chip mode-tab"
                onClick={() => {
                  setMode('practice');
                  setRushActive(false);
                  setRushOver(false);
                  loadPuzzle(puzzleIdx, false);
                }}
              >
                <Sparkles />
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
                onClick={() => {
                  setMode('openings');
                  setRushActive(false);
                  setRushOver(false);
                  loadOpening(openingIdx, openingDrillMode);
                }}
              >
                <BookOpen />
                Openings
              </button>
            </div>
            <button
              type="button"
              className="dash-chip"
              aria-pressed={pov3d}
              onClick={() => setPov3d((v) => !v)}
            >
              <Box />
              {pov3d ? '3D POV' : '2D Flat'}
            </button>
            <span className="hud-pill streak">
              <WinStreakFlameIcon />
              {mode === 'openings'
                ? `${masteredOpenings.length}/${OPENING_LESSONS.length} Mastered`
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
              orientation={mode === 'openings' ? activeOpening.side : puzzle.orientation}
              pieceSet={preferences.pieceSet}
              boardTheme={preferences.boardTheme}
              trailFx={preferences.trailFx}
              selectedSquare={
                mode !== 'openings' && showHint && !selectedSquare
                  ? puzzle.hintSquare
                  : selectedSquare
              }
              legalTargets={legalTargets}
              lastMove={lastMove}
              hintArrow={solutionArrow}
              checkedKingSquare={checkedKingSquare}
              checkmateFx={mode === 'openings' ? null : checkmateFx}
              soundEnabled={preferences.soundEnabled}
              onCheckmateImpact={() => setShakeKey((k) => k + 1)}
              onFinishCheckmate={() =>
                setCheckmateFx((prev) => (prev ? { ...prev, finisherActive: false } : null))
              }
              pendingPromotion={null}
              activePopup={null}
              shakeKey={shakeKey}
              pov3d={pov3d}
              reducedFx={preferences.reducedFx}
              disabled={
                mode === 'openings'
                  ? openingComplete
                  : status === 'solved' || (mode === 'rush' && (!rushActive || rushOver))
              }
              allowedColors={[mode === 'openings' ? activeOpening.side : puzzle.orientation]}
              onSelectSquare={selectSquare}
              onAttemptMove={attemptMove}
              onConfirmPromotion={() => {}}
              onCancelPromotion={() => {}}
              onClearSelection={() => setSelectedSquare(null)}
            />
          </div>

          <div className="puzzle-side-col">
            {mode === 'openings' ? (
              <>
                <section className="dash-card opening-lesson-card" aria-label="Active opening lesson">
                  <div className="dash-card-head">
                    <div className="dash-quests-title inline-flex items-baseline gap-2">
                      <h2>{activeOpening.name}</h2>
                      <small>{activeOpening.eco}</small>
                    </div>
                    <span className="dash-ready-pill">
                      {activeOpening.side === 'w' ? 'White' : 'Black'} · {activeOpening.style}
                    </span>
                  </div>

                  {/* Guided vs Memory Drill Mode Switch */}
                  <div className="opening-mode-toggle" role="group" aria-label="Learning mode">
                    <button
                      type="button"
                      className="puzzle-filter-chip"
                      aria-pressed={openingDrillMode === 'guided'}
                      onClick={() => loadOpening(openingIdx, 'guided')}
                    >
                      <BookOpen /> Guided (Arrows)
                    </button>
                    <button
                      type="button"
                      className="puzzle-filter-chip"
                      aria-pressed={openingDrillMode === 'drill'}
                      onClick={() => loadOpening(openingIdx, 'drill')}
                    >
                      <GraduationCap /> Memory Drill
                    </button>
                  </div>

                  <p className="puzzle-prompt">{activeOpening.summary}</p>

                  {/* Visual Opening Line Strip showing each move's piece + SAN */}
                  <div className="opening-move-strip" aria-label="Opening move sequence">
                    {openingStepsMeta.map((step, idx) => {
                      const isDone = openingComplete || idx < openingStepIdx;
                      const isCurrent = !openingComplete && idx === openingStepIdx;
                      const revealPill =
                        isDone ||
                        openingDrillMode === 'guided' ||
                        (isCurrent && (showHint || showSolution));
                      return (
                        <span
                          key={`${activeOpening.id}-${idx}`}
                          className={
                            'opening-step-pill' +
                            (isDone ? ' done' : isCurrent ? ' current' : ' upcoming')
                          }
                          title={
                            revealPill
                              ? `${step.moveNumber}${step.color === 'w' ? '.' : '...'} ${PIECE_DISPLAY_NAMES[step.piece]} ${step.san}`
                              : `Step ${idx + 1} (Memory Drill)`
                          }
                        >
                          {step.color === 'w' && (
                            <em className="opening-step-num">{step.moveNumber}.</em>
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
                      (openingComplete ? ' solved' : status === 'wrong' ? ' wrong' : '')
                    }
                    role="status"
                  >
                    <div className="opening-coach-head">
                      <span className="opening-coach-piece" aria-hidden="true">
                        {openingComplete ? (
                          <img
                            src={getPieceAssetPath(activeOpening.side, 'k', preferences.pieceSet)}
                            alt=""
                            draggable={false}
                          />
                        ) : currentOpeningStep && revealCurrentOpeningPiece ? (
                          <img
                            src={getPieceAssetPath(
                              currentOpeningStep.color,
                              currentOpeningStep.piece,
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
                        <b>
                          {openingComplete
                            ? '✓ Opening Mastered!'
                            : status === 'wrong'
                              ? 'Not the book move — try again!'
                              : currentOpeningStep && revealCurrentOpeningPiece
                                ? `Step ${openingStepIdx + 1}/${activeOpening.steps.length} · ${PIECE_DISPLAY_NAMES[currentOpeningStep.piece]} ${currentOpeningStep.from} → ${currentOpeningStep.to} (${currentOpeningStep.san})`
                                : `Step ${Math.min(openingStepIdx + 1, activeOpening.steps.length)}/${activeOpening.steps.length} · Play from memory`}
                        </b>
                        <span>
                          {openingDrillMode === 'drill' && !openingComplete && !showHint
                            ? activeOpening.keyIdea
                            : openingNote || activeOpening.keyIdea}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="puzzle-actions">
                    {openingComplete ? (
                      openingDrillMode === 'guided' ? (
                        <button
                          type="button"
                          className="primary"
                          onClick={() => loadOpening(openingIdx, 'drill')}
                        >
                          <GraduationCap />
                          Drill from Memory
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="primary"
                          onClick={() =>
                            loadOpening((openingIdx + 1) % OPENING_LESSONS.length, 'guided')
                          }
                        >
                          Next Opening
                          <ArrowRight />
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        className="soft"
                        onClick={() => setShowHint(true)}
                        disabled={openingDrillMode === 'guided'}
                      >
                        <Lightbulb />
                        {openingDrillMode === 'guided' ? 'Arrow Shown' : 'Show Move'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="soft"
                      onClick={() => loadOpening(openingIdx, openingDrillMode)}
                    >
                      <RotateCcw />
                      Restart Line
                    </button>
                  </div>
                </section>

                <section className="dash-card">
                  <div className="dash-card-head">
                    <h2>Opening Handbook</h2>
                    <small>
                      {openingPageStart + 1}–
                      {Math.min(openingPageStart + PUZZLES_PER_PAGE, filteredOpeningIndices.length)}{' '}
                      of {filteredOpeningIndices.length}
                    </small>
                  </div>

                  <div className="puzzle-filter-row" role="tablist" aria-label="Filter openings">
                    {(['All', 'White', 'Black', 'Gambits'] as const).map((tab) => (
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

                  <div className="puzzle-pack-list">
                    {visibleOpeningIndices.map((idx) => {
                      const item = OPENING_LESSONS[idx];
                      const mastered = masteredOpenings.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={'puzzle-pack-btn' + (idx === openingIdx ? ' active' : '')}
                          onClick={() => loadOpening(idx, openingDrillMode)}
                        >
                          <span className="opening-list-item-main">
                            <img
                              className="opening-list-piece"
                              src={getPieceAssetPath(item.side, 'n', preferences.pieceSet)}
                              alt={item.side === 'w' ? 'White' : 'Black'}
                              draggable={false}
                            />
                            <span>
                              <b>
                                {item.name} <em className="opening-eco-mini">{item.eco}</em>
                              </b>
                              <small>
                                {item.side === 'w' ? 'White' : 'Black'} · {item.style}
                              </small>
                            </span>
                          </span>
                          {mastered ? (
                            <Check className="solved-check" />
                          ) : (
                            <small>{item.steps.length} plies</small>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {openingTotalPages > 1 && (
                    <nav className="arcade-pager" aria-label="Opening handbook pages">
                      <button
                        type="button"
                        className="pager-btn"
                        disabled={safeOpeningPage <= 0}
                        onClick={() => setOpeningPage((p) => Math.max(0, p - 1))}
                        aria-label="Previous opening page"
                      >
                        <ChevronLeft />
                        Prev
                      </button>
                      <div className="pager-dots" aria-live="polite">
                        {Array.from({ length: openingTotalPages }, (_, i) => (
                          <button
                            key={i}
                            type="button"
                            className={'pager-dot' + (i === safeOpeningPage ? ' active' : '')}
                            aria-label={`Page ${i + 1}`}
                            aria-current={i === safeOpeningPage ? 'page' : undefined}
                            onClick={() => setOpeningPage(i)}
                          >
                            {i + 1}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="pager-btn"
                        disabled={safeOpeningPage >= openingTotalPages - 1}
                        onClick={() =>
                          setOpeningPage((p) => Math.min(openingTotalPages - 1, p + 1))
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
                    <Flame /> Puzzle Rush · 3 Min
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
                    <h2>{puzzle.title}</h2>
                    <span className="dash-ready-pill">{puzzle.theme}</span>
                  </div>
                  <p className="puzzle-prompt">{puzzle.prompt}</p>

                  <div className="quest-rewards-row">
                    <span className="quest-reward-chip">+{puzzle.xpReward} XP</span>
                    <span className="quest-reward-chip">
                      <GoldCoinIcon />+{puzzle.coinsReward}
                    </span>
                    <span className="quest-reward-chip">{puzzle.difficulty}</span>
                  </div>

                  {status === 'wrong' && (
                    <p className="puzzle-feedback wrong" role="alert">
                      Not quite — try a sharper tactical move!
                    </p>
                  )}
                  {status === 'solved' && (
                    <p className="puzzle-feedback solved" role="status">
                      <Check /> Brilliant! Puzzle solved
                      {alreadySolved ? '!' : ` (+${puzzle.xpReward} XP)`}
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
                            <b>{item.title}</b>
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
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
