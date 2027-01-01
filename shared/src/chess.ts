import type { Chess, Move } from 'chess.js';
import type {
  CapturedSummary,
  FileChar,
  GameResult,
  MatchOptions,
  MoveRecord,
  PieceColor,
  PieceType,
  PromotionPiece,
  RankChar,
  Seat,
  Square,
} from './types.js';

export function timeoutResult(game: Chess, flagged: PieceColor): GameResult {
  const opponent = flagged === 'w' ? 'b' : 'w';
  // A lone king can never mate, even with help from the flagging side.
  const hasPiece = game.board().some(row => row.some(p => p?.color === opponent && p.type !== 'k'));
  if (!hasPiece || game.isInsufficientMaterial()) return { winner: 'draw', reason: 'insufficient' };
  return { winner: opponent, reason: 'timeout' };
}

export function getRoundSeconds(options: MatchOptions, round: number): number {
  if (options.series && options.escalating) {
    return round <= 1 ? 300 : round === 2 ? 180 : 60;
  }
  return options.seconds;
}

/**
 * Resolves a player's piece color for a given round & seat, respecting Seat 0's
 * chosen Round 1 color ('w' or 'b') and alternating colors cleanly across Best-of-3 rounds.
 */
export function getSeatColor(
  round: number,
  seat: Seat,
  seat0Round1Color: PieceColor = 'w',
): PieceColor {
  const seat0IsWhite = round % 2 === 1 ? seat0Round1Color === 'w' : seat0Round1Color === 'b';
  return (seat === 0 ? seat0IsWhite : !seat0IsWhite) ? 'w' : 'b';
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

function squareToIndices(sq: Square): [number, number] {
  return [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
}

function indicesToSquare(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

function pieceAttacksSquare(
  chess: Chess,
  from: Square,
  type: PieceType,
  color: PieceColor,
  target: Square,
): boolean {
  const [f1, r1] = squareToIndices(from);
  const [f2, r2] = squareToIndices(target);
  const df = f2 - f1;
  const dr = r2 - r1;
  if (df === 0 && dr === 0) return false;

  if (type === 'p') {
    const dir = color === 'w' ? 1 : -1;
    return dr === dir && Math.abs(df) === 1;
  }
  if (type === 'n') {
    return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
  }
  if (type === 'k') {
    return Math.abs(df) <= 1 && Math.abs(dr) <= 1;
  }

  const isOrtho = df === 0 || dr === 0;
  const isDiag = Math.abs(df) === Math.abs(dr);
  if (type === 'r' && !isOrtho) return false;
  if (type === 'b' && !isDiag) return false;
  if (type === 'q' && !isOrtho && !isDiag) return false;

  const stepF = Math.sign(df);
  const stepR = Math.sign(dr);
  let f = f1 + stepF;
  let r = r1 + stepR;
  while (f !== f2 || r !== r2) {
    const mid = indicesToSquare(f, r);
    if (!mid || chess.get(mid)) return false;
    f += stepF;
    r += stepR;
  }
  return true;
}

/**
 * Resolves the piece and square delivering checkmate (preferring the moved piece or castling rook
 * when it directly checks the king, and falling back to a discovered attacker otherwise).
 */
export function findCheckmateAttacker(
  chess: Chess,
  winner: PieceColor,
  loserKingSquare: Square,
  lastMove?: {
    to: Square;
    piece: PieceType;
    promotion?: PromotionPiece;
    isCastle?: 'kingside' | 'queenside' | null;
  },
): { square: Square; piece: PieceType } {
  if (lastMove) {
    const movedPiece: PieceType = lastMove.promotion ?? lastMove.piece;
    if (pieceAttacksSquare(chess, lastMove.to, movedPiece, winner, loserKingSquare)) {
      return { square: lastMove.to, piece: movedPiece };
    }
    if (lastMove.isCastle) {
      const rank = winner === 'w' ? '1' : '8';
      const rookSq = `${lastMove.isCastle === 'kingside' ? 'f' : 'd'}${rank}` as Square;
      if (pieceAttacksSquare(chess, rookSq, 'r', winner, loserKingSquare)) {
        return { square: rookSq, piece: 'r' };
      }
    }
  }

  // Discovered checkmate: find the winning piece actually giving check
  let best: { square: Square; piece: PieceType } | null = null;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== winner) continue;
      const sq = cell.square as Square;
      const type = cell.type as PieceType;
      if (pieceAttacksSquare(chess, sq, type, winner, loserKingSquare)) {
        if (!best || PIECE_VALUES[type] > PIECE_VALUES[best.piece]) {
          best = { square: sq, piece: type };
        }
      }
    }
  }

  if (best) return best;
  return {
    square: lastMove?.to ?? loserKingSquare,
    piece: lastMove?.promotion ?? lastMove?.piece ?? 'q',
  };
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
export function detectKnightForkTargets(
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
