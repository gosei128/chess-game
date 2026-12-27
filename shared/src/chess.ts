import type { Chess, Move } from 'chess.js';
import type {
  CapturedSummary,
  FileChar,
  MatchOptions,
  MoveRecord,
  PieceColor,
  PieceType,
  PromotionPiece,
  RankChar,
  Square,
} from './types.js';

export function getRoundSeconds(options: MatchOptions, round: number): number {
  if (options.series && options.escalating) {
    return round <= 1 ? 300 : round === 2 ? 180 : 60;
  }
  return options.seconds;
}

export const FILES: readonly FileChar[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS_WHITE_TOP: readonly RankChar[] = ['8', '7', '6', '5', '4', '3', '2', '1'];
export const RANKS_BLACK_TOP: readonly RankChar[] = ['1', '2', '3', '4', '5', '6', '7', '8'];

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_DISPLAY_ORDER: Record<PieceType, number> = {
  q: 0,
  r: 1,
  b: 2,
  n: 3,
  p: 4,
  k: 5,
};

export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function getPieceAssetPath(
  color: PieceColor,
  type: PieceType,
  pieceSet = 'cburnett',
): string {
  return `/pieces/${pieceSet}/${color}${type.toUpperCase()}.svg`;
}

export function getBoardSquares(orientation: PieceColor): Square[] {
  const files = orientation === 'w' ? FILES : [...FILES].reverse();
  const ranks = orientation === 'w' ? RANKS_WHITE_TOP : RANKS_BLACK_TOP;
  const squares: Square[] = [];

  for (const rank of ranks) {
    for (const file of files) {
      squares.push(`${file}${rank}` as Square);
    }
  }
  return squares;
}

export function isLightSquare(square: Square): boolean {
  const fileIndex = square.charCodeAt(0) - 'a'.charCodeAt(0);
  const rankNumber = Number(square[1]);
  return (fileIndex + rankNumber) % 2 === 0;
}

export function squareToGridCoords(
  square: Square,
  orientation: PieceColor,
): { row: number; col: number } {
  const fileIndex = square.charCodeAt(0) - 'a'.charCodeAt(0);
  const rankIndex = Number(square[1]) - 1; // 0 for rank '1', 7 for rank '8'

  if (orientation === 'w') {
    return { row: 7 - rankIndex, col: fileIndex };
  }
  return { row: rankIndex, col: 7 - fileIndex };
}

export function gridCoordsToSquare(
  row: number,
  col: number,
  orientation: PieceColor,
): Square | null {
  if (row < 0 || row > 7 || col < 0 || col > 7) return null;
  const fileIndex = orientation === 'w' ? col : 7 - col;
  const rankNumber = orientation === 'w' ? 8 - row : row + 1;
  return `${FILES[fileIndex]}${rankNumber}` as Square;
}

export function findKingSquare(chess: Chess, color: PieceColor): Square | null {
  const board = chess.board();
  for (const row of board) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === color) {
        return cell.square as Square;
      }
    }
  }
  return null;
}

export function isPromotionMove(chess: Chess, from: Square, to: Square): boolean {
  const moves = chess.moves({ square: from, verbose: true });
  return moves.some((m) => m.to === to && Boolean(m.promotion));
}

export function toMoveRecord(move: Move, ply: number, chessAfter: Chess): MoveRecord {
  const flags = move.flags;
  let isCastle: 'kingside' | 'queenside' | null = null;
  if (flags.includes('k')) isCastle = 'kingside';
  else if (flags.includes('q')) isCastle = 'queenside';

  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color: move.color as PieceColor,
    from: move.from as Square,
    to: move.to as Square,
    piece: move.piece as PieceType,
    captured: move.captured as PieceType | undefined,
    promotion: move.promotion as PromotionPiece | undefined,
    san: move.san,
    flags,
    fenAfter: move.after,
    isCheck: chessAfter.inCheck(),
    isCheckmate: chessAfter.isCheckmate(),
    isCastle,
    isEnPassant: flags.includes('e'),
  };
}

export function computeCapturedSummary(chess: Chess): CapturedSummary {
  const history = chess.history({ verbose: true });
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  for (const move of history) {
    if (move.captured) {
      const cap = move.captured as PieceType;
      if (move.color === 'w') {
        capturedByWhite.push(cap);
      } else {
        capturedByBlack.push(cap);
      }
    }
  }

  capturedByWhite.sort((a, b) => PIECE_DISPLAY_ORDER[a] - PIECE_DISPLAY_ORDER[b]);
  capturedByBlack.sort((a, b) => PIECE_DISPLAY_ORDER[a] - PIECE_DISPLAY_ORDER[b]);

  // Calculate live material advantage directly from current board (reflects promotions accurately)
  let whiteMaterial = 0;
  let blackMaterial = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const value = PIECE_VALUES[cell.type as PieceType];
      if (cell.color === 'w') whiteMaterial += value;
      else blackMaterial += value;
    }
  }

  return {
    capturedByWhite,
    capturedByBlack,
    materialDiff: whiteMaterial - blackMaterial,
  };
}
