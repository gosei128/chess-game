import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  Box,
  Check,
  Lightbulb,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  findCheckmateAttacker,
  findKingSquare,
  type PieceColor,
  type PieceType,
  type Square,
  type UserPreferences,
} from '@arcade-chess/shared';
import type { BoardPieceCell, LastMoveInfo, LegalTargetInfo } from '../../hooks/useChessGame';
import type { ProgressionState } from '../../lib/progression';
import { TACTICAL_PUZZLES } from '../../lib/puzzles';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard, type CheckmateFxState } from '../board/ChessBoard';
import { GoldCoinIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';

interface PuzzlePageProps {
  preferences: UserPreferences;
  progression: ProgressionState;
  onPuzzleSolved: (puzzleId: string, xp: number, coins: number) => void;
}

export function PuzzlePage({ preferences, progression, onPuzzleSolved }: PuzzlePageProps) {
  const firstUnsolvedIdx = useMemo(() => {
    const idx = TACTICAL_PUZZLES.findIndex((p) => !progression.solvedPuzzles.includes(p.id));
    return idx >= 0 ? idx : 0;
  }, []);

  const [puzzleIdx, setPuzzleIdx] = useState(firstUnsolvedIdx);
  const puzzle = TACTICAL_PUZZLES[puzzleIdx];

  const chessRef = useRef<Chess>(new Chess(puzzle.fen));
  const [version, setVersion] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<LastMoveInfo | null>(null);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'solved'>('playing');
  const [showHint, setShowHint] = useState(false);
  const [pov3d, setPov3d] = useState(true);
  const [shakeKey, setShakeKey] = useState(0);
  const [checkmateFx, setCheckmateFx] = useState<CheckmateFxState | null>(null);
  const replyTimerRef = useRef<number | null>(null);

  const loadPuzzle = useCallback((idx: number) => {
    if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
    const target = TACTICAL_PUZZLES[idx];
    chessRef.current = new Chess(target.fen);
    setPuzzleIdx(idx);
    setStepIdx(0);
    setSelectedSquare(null);
    setLastMove(null);
    setStatus('playing');
    setShowHint(false);
    setCheckmateFx(null);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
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
    if (!selectedSquare || status === 'solved') return map;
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
  }, [chess, selectedSquare, status, version]);

  const checkedKingSquare = useMemo(
    () => (chess.inCheck() ? findKingSquare(chess, chess.turn() as PieceColor) : null),
    [chess, version],
  );

  const attemptMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (status === 'solved') return false;
      const expectedUci = puzzle.line[stepIdx];
      if (!expectedUci) return false;

      const uci = from + to;
      if (uci !== expectedUci.slice(0, 4)) {
        // Wrong move feedback — shake board gently and keep position intact
        soundEngine.playCheck(preferences.soundEnabled);
        setShakeKey((k) => k + 1);
        setSelectedSquare(null);
        setStatus('wrong');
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
        ply: stepIdx + 1,
      });
      setVersion((v) => v + 1);

      const nextStep = stepIdx + 1;
      if (nextStep >= puzzle.line.length) {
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
          soundEngine.playVictory(preferences.soundEnabled);
        }
        onPuzzleSolved(puzzle.id, puzzle.xpReward, puzzle.coinsReward);
        return true;
      }

      if (applied.captured) soundEngine.playCapture(preferences.soundEnabled);
      else soundEngine.playMove(preferences.soundEnabled);

      // Play forced opponent reply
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
      }, 420);

      return true;
    },
    [onPuzzleSolved, preferences.reducedFx, preferences.soundEnabled, puzzle, status, stepIdx],
  );

  const selectSquare = useCallback(
    (square: Square) => {
      if (status === 'solved') return;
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
    [attemptMove, legalTargets, selectedSquare, status],
  );

  const alreadySolved = progression.solvedPuzzles.includes(puzzle.id);

  return (
    <main className="subpage" aria-label="Daily Tactical Puzzles">
      <div className="subpage-shell">
        <header className="subpage-header">
          <div>
            <h1>Daily Tactical Puzzles</h1>
            <p>Sharpen your vision with quick arcade checkmates and tactical forks.</p>
          </div>
          <div className="dash-balances">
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
              {progression.puzzleStreak} solved streak
            </span>
            <span className="hud-pill coins">
              <Sparkles />
              {progression.solvedPuzzles.length} / {TACTICAL_PUZZLES.length} cleared
            </span>
          </div>
        </header>

        <div className="puzzle-layout">
          <div className="puzzle-board-col">
            <ChessBoard
              boardPieces={boardPieces}
              turn={chess.turn() as PieceColor}
              orientation={puzzle.orientation}
              pieceSet={preferences.pieceSet}
              boardTheme={preferences.boardTheme}
              trailFx={preferences.trailFx}
              selectedSquare={showHint && !selectedSquare ? puzzle.hintSquare : selectedSquare}
              legalTargets={legalTargets}
              lastMove={lastMove}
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
              pov3d={pov3d}
              reducedFx={preferences.reducedFx}
              disabled={status === 'solved'}
              allowedColors={[puzzle.orientation]}
              onSelectSquare={selectSquare}
              onAttemptMove={attemptMove}
              onConfirmPromotion={() => {}}
              onCancelPromotion={() => {}}
              onClearSelection={() => setSelectedSquare(null)}
            />
          </div>

          <div className="puzzle-side-col">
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
                  <Check /> Brilliant! Puzzle solved{alreadySolved ? '!' : ` (+${puzzle.xpReward} XP)`}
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
                <small>{TACTICAL_PUZZLES.length} Tactics</small>
              </div>
              <div className="puzzle-pack-list">
                {TACTICAL_PUZZLES.map((item, idx) => {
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
                      {done ? <Check className="solved-check" /> : <small>{item.difficulty}</small>}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
