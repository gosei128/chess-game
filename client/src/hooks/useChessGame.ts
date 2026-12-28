import { useCallback, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  PIECE_VALUES,
  computeCapturedSummary,
  findCheckmateAttacker,
  findKingSquare,
  isPromotionMove,
  toMoveRecord,
  type CapturedSummary,
  type GameResult,
  type MoveRecord,
  type PendingPromotion,
  type PieceColor,
  type PieceType,
  type PromotionPiece,
  type Square,
  type RoomMove,
} from '@arcade-chess/shared';
import { fxBus } from '../lib/fxBus';

export interface LegalTargetInfo {
  to: Square;
  isCapture: boolean;
  isPromotion: boolean;
}

export interface BoardPieceCell {
  color: PieceColor;
  type: PieceType;
}

export interface LastMoveInfo {
  from: Square;
  to: Square;
  piece: PieceType;
  color: PieceColor;
  captured?: PieceType;
  promotion?: PromotionPiece;
  isCastle?: 'kingside' | 'queenside' | null;
  isEnPassant?: boolean;
  isFork?: boolean;
  ply: number;
}

export interface ChessGameState {
  fen: string;
  turn: PieceColor;
  boardPieces: Map<Square, BoardPieceCell>;
  moves: MoveRecord[];
  selectedSquare: Square | null;
  legalTargets: Map<Square, LegalTargetInfo>;
  pendingPromotion: PendingPromotion | null;
  lastMove: LastMoveInfo | null;
  checkedKingSquare: Square | null;
  capturedSummary: CapturedSummary;
  result: GameResult | null;
  inCheck: boolean;
}

const KNIGHT_OFFSETS: ReadonlyArray<[number, number]> = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

/**
 * Detects whether a Knight that just landed on `square` forks 2+ enemy high-value pieces
 * (King, Queen, Rook, Bishop, or Knight).
 */
function detectKnightForkTargets(
  chess: Chess,
  square: Square,
  attackerColor: PieceColor,
): Square[] {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = Number(square[1]) - 1;
  const enemyColor: PieceColor = attackerColor === 'w' ? 'b' : 'w';
  const targets: Square[] = [];

  for (const [df, dr] of KNIGHT_OFFSETS) {
    const nf = fileIdx + df;
    const nr = rankIdx + dr;
    if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
    const targetSq = `${String.fromCharCode(97 + nf)}${nr + 1}` as Square;
    const piece = chess.get(targetSq);
    if (!piece || piece.color !== enemyColor) continue;
    const val = PIECE_VALUES[piece.type as PieceType];
    if (piece.type === 'k' || val >= 3) {
      targets.push(targetSq);
    }
  }

  return targets.length >= 2 ? targets : [];
}

function evaluateGameEnd(chess: Chess): GameResult | null {
  if (chess.isCheckmate()) {
    const winner: PieceColor = chess.turn() === 'w' ? 'b' : 'w';
    return { winner, reason: 'checkmate' };
  }
  if (chess.isStalemate()) {
    return { winner: 'draw', reason: 'stalemate' };
  }
  if (chess.isThreefoldRepetition()) {
    return { winner: 'draw', reason: 'threefold' };
  }
  if (chess.isInsufficientMaterial()) {
    return { winner: 'draw', reason: 'insufficient' };
  }
  if (chess.isDraw()) {
    return { winner: 'draw', reason: 'fifty-move' };
  }
  return null;
}

export function useChessGame(submit?: (move: RoomMove) => void) {
  const chessRef = useRef<Chess>(new Chess());
  const [version, setVersion] = useState(0);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [manualResult, setManualResult] = useState<GameResult | null>(null);
  const [lastMoveFork, setLastMoveFork] = useState(false);

  const chess = chessRef.current;

  const autoResult = useMemo(() => evaluateGameEnd(chess), [chess, version]);
  const result = manualResult ?? autoResult;
  const isGameOver = result !== null;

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
    if (!selectedSquare || isGameOver) return map;

    const verboseMoves = chess.moves({ square: selectedSquare, verbose: true });
    for (const m of verboseMoves) {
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
  }, [chess, selectedSquare, isGameOver, version]);

  const inCheck = useMemo(() => chess.inCheck(), [chess, version]);
  const checkedKingSquare = useMemo(
    () => (inCheck ? findKingSquare(chess, chess.turn() as PieceColor) : null),
    [chess, inCheck, version],
  );
  const capturedSummary = useMemo(() => computeCapturedSummary(chess), [chess, version]);
  const lastMove = useMemo<LastMoveInfo | null>(() => {
    const last = moves[moves.length - 1];
    return last
      ? {
          from: last.from,
          to: last.to,
          piece: last.piece,
          color: last.color,
          captured: last.captured,
          promotion: last.promotion,
          isCastle: last.isCastle,
          isEnPassant: last.isEnPassant,
          isFork: lastMoveFork,
          ply: last.ply,
        }
      : null;
  }, [moves, lastMoveFork]);

  const commitMove = useCallback(
    (from: Square, to: Square, promotion?: PromotionPiece): MoveRecord | null => {
      if (manualResult || evaluateGameEnd(chessRef.current)) return null;

      try {
        const applied = chessRef.current.move({ from, to, promotion });
        if (!applied) return null;

        const nextPly = chessRef.current.history().length;
        const record = toMoveRecord(applied, nextPly, chessRef.current);

        const forkTargets =
          record.piece === 'n'
            ? detectKnightForkTargets(chessRef.current, record.to, record.color)
            : [];

        setLastMoveFork(forkTargets.length >= 2);
        setMoves((prev) => [...prev, record]);
        setSelectedSquare(null);
        setPendingPromotion(null);
        setVersion((v) => v + 1);

        if (record.captured) {
          fxBus.emit({
            type: 'capture',
            from: record.from,
            to: record.to,
            piece: record.piece,
            captured: record.captured,
            color: record.color,
          });
        } else {
          fxBus.emit({
            type: 'move',
            from: record.from,
            to: record.to,
            piece: record.piece,
            color: record.color,
          });
        }

        if (forkTargets.length >= 2) {
          fxBus.emit({
            type: 'fork',
            square: record.to,
            targets: forkTargets,
            color: record.color,
          });
        }

        if (record.isCastle) {
          fxBus.emit({
            type: 'castle',
            side: record.isCastle,
            color: record.color,
            kingTo: record.to,
          });
        }

        if (record.isEnPassant) {
          fxBus.emit({
            type: 'enPassant',
            from: record.from,
            to: record.to,
            color: record.color,
          });
        }

        if (record.promotion) {
          fxBus.emit({
            type: 'promotion',
            square: record.to,
            promotedTo: record.promotion,
            color: record.color,
          });
        }

        if (record.isCheckmate) {
          const loserKing = findKingSquare(chessRef.current, chessRef.current.turn() as PieceColor);
          if (loserKing) {
            const attacker = findCheckmateAttacker(chessRef.current, record.color, loserKing, {
              to: record.to,
              piece: record.piece,
              promotion: record.promotion,
              isCastle: record.isCastle,
            });
            fxBus.emit({
              type: 'checkmate',
              winner: record.color,
              loserKingSquare: loserKing,
              attackerSquare: attacker.square,
              attackerPiece: attacker.piece,
            });
          }
        } else if (record.isCheck) {
          const kingSq = findKingSquare(chessRef.current, chessRef.current.turn() as PieceColor);
          if (kingSq) {
            fxBus.emit({
              type: 'check',
              kingSquare: kingSq,
              attackerColor: record.color,
            });
          }
        }

        return record;
      } catch {
        return null;
      }
    },
    [manualResult],
  );

  const attemptMove = useCallback(
    (from: Square, to: Square, explicitPromotion?: PromotionPiece): boolean => {
      if (isGameOver) return false;

      if (!explicitPromotion && isPromotionMove(chessRef.current, from, to)) {
        const piece = chessRef.current.get(from);
        if (piece) {
          setPendingPromotion({ from, to, color: piece.color as PieceColor });
          setSelectedSquare(from);
          return true;
        }
      }

      if (submit) {
        if (!chessRef.current.moves({ square: from, verbose: true }).some((m) => m.to === to))
          return false;
        submit({ from, to, promotion: explicitPromotion });
        return true;
      }
      return commitMove(from, to, explicitPromotion) !== null;
    },
    [commitMove, isGameOver, submit],
  );

  const confirmPromotion = useCallback(
    (promotionPiece: PromotionPiece) => {
      if (!pendingPromotion) return;
      attemptMove(pendingPromotion.from, pendingPromotion.to, promotionPiece);
    },
    [pendingPromotion, attemptMove],
  );

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSelectedSquare(null);
  }, []);

  const selectSquare = useCallback(
    (square: Square) => {
      if (isGameOver) return;

      if (pendingPromotion) {
        setPendingPromotion(null);
      }

      const turn = chessRef.current.turn() as PieceColor;
      const pieceOnSquare = chessRef.current.get(square);

      if (selectedSquare && legalTargets.has(square)) {
        attemptMove(selectedSquare, square);
        return;
      }

      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      if (pieceOnSquare && pieceOnSquare.color === turn) {
        setSelectedSquare(square);
        return;
      }

      setSelectedSquare(null);
    },
    [attemptMove, isGameOver, legalTargets, pendingPromotion, selectedSquare],
  );

  const clearSelection = useCallback(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, []);

  const resign = useCallback(
    (resigningColor?: PieceColor) => {
      if (isGameOver) return;
      const loser = resigningColor ?? (chessRef.current.turn() as PieceColor);
      const winner: PieceColor = loser === 'w' ? 'b' : 'w';
      setManualResult({ winner, reason: 'resignation' });
      setSelectedSquare(null);
      setPendingPromotion(null);
    },
    [isGameOver],
  );

  const agreeDraw = useCallback(() => {
    if (isGameOver) return;
    setManualResult({ winner: 'draw', reason: 'draw-agreement' });
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [isGameOver]);

  const flagTimeout = useCallback(
    (timedOutColor: PieceColor) => {
      if (isGameOver) return;
      const winner: PieceColor = timedOutColor === 'w' ? 'b' : 'w';
      setManualResult({ winner, reason: 'timeout' });
      setSelectedSquare(null);
      setPendingPromotion(null);
    },
    [isGameOver],
  );

  const undoMoves = useCallback((plies = 1) => {
    if (plies <= 0) return;
    let undone = 0;
    for (let i = 0; i < plies; i++) {
      if (chessRef.current.undo()) undone++;
      else break;
    }
    if (undone === 0) return;
    setMoves((prev) => prev.slice(0, Math.max(0, prev.length - undone)));
    setSelectedSquare(null);
    setPendingPromotion(null);
    setManualResult(null);
    setLastMoveFork(false);
    setVersion((v) => v + 1);
  }, []);

  const resetGame = useCallback((customFen?: string) => {
    chessRef.current = new Chess(customFen);
    setMoves([]);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setManualResult(null);
    setLastMoveFork(false);
    setVersion((v) => v + 1);
  }, []);

  const state: ChessGameState = {
    fen: chess.fen(),
    turn: chess.turn() as PieceColor,
    boardPieces,
    moves,
    selectedSquare,
    legalTargets,
    pendingPromotion,
    lastMove,
    checkedKingSquare,
    capturedSummary,
    result,
    inCheck,
  };

  return {
    state,
    commitMove,
    selectSquare,
    attemptMove,
    confirmPromotion,
    cancelPromotion,
    clearSelection,
    resign,
    agreeDraw,
    flagTimeout,
    undoMoves,
    resetGame,
  };
}
