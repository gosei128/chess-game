import { Chess } from 'chess.js';
import type { GameResult, MoveRecord, PieceColor, PieceType, PromotionPiece, Square } from '@arcade-chess/shared';
import type { MoveQuality } from './moveQuality';
import { detectOpening } from './openings';

export interface PositionEval {
  /** Centipawn score from White's perspective (+ = White better, - = Black better) */
  scoreCp: number;
  /** Mate in N moves if forced mate detected (+N = White mates, -N = Black mates) */
  mateIn: number | null;
  /** Engine-recommended best move from this position (for Best-Move review arrows) */
  bestMove?: { from: Square; to: Square; promotion?: PromotionPiece } | null;
}

export interface ReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  brilliants: number;
  blunders: number;
  inaccuracies: number;
  /** Ply-indexed derived badges (merges arcade MoveQuality + eval swing drops) */
  swingTags: Record<number, 'brilliant' | 'great' | 'inaccuracy' | 'blunder'>;
}

export function formatEvalLabel(ev: PositionEval): string {
  if (ev.mateIn !== null) {
    return `${ev.mateIn > 0 ? '+' : '-'}M${Math.abs(ev.mateIn)}`;
  }
  const pawns = ev.scoreCp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/** Converts centipawns to White's visual bar percentage (5..95, or 0/100 on mate). */
export function evalToWhitePercent(ev: PositionEval): number {
  if (ev.mateIn !== null) {
    return ev.mateIn > 0 ? 100 : 0;
  }
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * ev.scoreCp)) - 1);
  return Math.max(5, Math.min(95, Math.round(pct * 10) / 10));
}

export function buildPgn(params: {
  white: string;
  black: string;
  moves: MoveRecord[];
  result: GameResult | null;
  opening?: string | null;
  eco?: string | null;
  date?: Date;
}): string {
  const { white, black, moves, result, opening, eco, date = new Date() } = params;
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const pgnResult = !result
    ? '*'
    : result.winner === 'w'
      ? '1-0'
      : result.winner === 'b'
        ? '0-1'
        : '1/2-1/2';

  const headers = [
    '[Event "Chess Larpers"]',
    '[Site "Chess Larpers"]',
    `[Date "${yyyy}.${mm}.${dd}"]`,
    `[White "${white.replace(/"/g, "'")}"]`,
    `[Black "${black.replace(/"/g, "'")}"]`,
    `[Result "${pgnResult}"]`,
  ];
  if (eco) headers.push(`[ECO "${eco}"]`);
  if (opening) headers.push(`[Opening "${opening.replace(/"/g, "'")}"]`);

  const tokens: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      tokens.push(`${m.moveNumber}. ${m.san}`);
    } else {
      if (i === 0) tokens.push(`${m.moveNumber}... ${m.san}`);
      else tokens.push(m.san);
    }
  }
  tokens.push(pgnResult);

  return `${headers.join('\n')}\n\n${tokens.join(' ')}`;
}

export function computeReviewStats(
  moves: MoveRecord[],
  evals: PositionEval[],
  grades: Record<number, MoveQuality>,
): ReviewSummary {
  const swingTags: ReviewSummary['swingTags'] = {};
  let whitePenalty = 0;
  let whiteMoves = 0;
  let blackPenalty = 0;
  let blackMoves = 0;
  let brilliants = 0;
  let blunders = 0;
  let inaccuracies = 0;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const before = evals[i]?.scoreCp ?? 0;
    const after = evals[i + 1]?.scoreCp ?? before;
    // Advantage drop from the mover's perspective (positive means the mover lost advantage)
    const cpLoss = Math.max(0, move.color === 'w' ? before - after : after - before);
    const cappedLoss = Math.min(600, cpLoss);

    if (move.color === 'w') {
      whiteMoves++;
      whitePenalty += cappedLoss;
    } else {
      blackMoves++;
      blackPenalty += cappedLoss;
    }

    const arcadeGrade = grades[move.ply];
    if (arcadeGrade === 'brilliant') {
      swingTags[move.ply] = 'brilliant';
      brilliants++;
    } else if (arcadeGrade === 'blunder' || cpLoss >= 260) {
      swingTags[move.ply] = 'blunder';
      blunders++;
    } else if (cpLoss >= 110) {
      swingTags[move.ply] = 'inaccuracy';
      inaccuracies++;
    } else if (cpLoss <= 15 && move.captured) {
      swingTags[move.ply] = 'great';
    }
  }

  const acc = (penalty: number, count: number) => {
    if (count === 0) return 100;
    const avgLoss = penalty / count;
    return Math.max(25, Math.min(99, Math.round(100 - avgLoss * 0.22)));
  };

  return {
    whiteAccuracy: acc(whitePenalty, whiteMoves),
    blackAccuracy: acc(blackPenalty, blackMoves),
    brilliants,
    blunders,
    inaccuracies,
    swingTags,
  };
}

/** Finds the next turning-point ply (blunder, inaccuracy, or brilliant) after `currentPly`, wrapping cleanly. */
export function findNextKeyMoment(
  totalPlies: number,
  swingTags: ReviewSummary['swingTags'],
  currentPly: number,
): number | null {
  const keyPlies = Object.entries(swingTags)
    .filter(([, tag]) => tag === 'blunder' || tag === 'inaccuracy' || tag === 'brilliant')
    .map(([ply]) => Number(ply))
    .filter((p) => p >= 1 && p <= totalPlies)
    .sort((a, b) => a - b);
  if (keyPlies.length === 0) return null;
  const next = keyPlies.find((p) => p > currentPly);
  return next ?? keyPlies[0];
}

export interface ImportedMatchData {
  startFen?: string;
  whiteName: string;
  blackName: string;
  moves: MoveRecord[];
  result: GameResult | null;
  opening: string | null;
  eco: string | null;
}

/**
 * Parses either a PGN string or a raw FEN string into a playable/reviewable match snapshot.
 * Returns null with an error string if invalid.
 */
export function parsePgnOrFen(
  rawInput: string,
): { ok: true; data: ImportedMatchData } | { ok: false; error: string } {
  const text = rawInput.trim();
  if (!text) return { ok: false, error: 'Paste a PGN game or FEN position first.' };

  // 1. Try FEN directly (single line with 4–6 space-separated fields & slash-delimited ranks)
  if (!text.includes('\n') && text.split('/').length === 8) {
    try {
      const sim = new Chess(text);
      return {
        ok: true,
        data: {
          startFen: sim.fen(),
          whiteName: 'White',
          blackName: 'Black',
          moves: [],
          result: null,
          opening: 'Custom FEN Position',
          eco: 'FEN',
        },
      };
    } catch {
      return { ok: false, error: 'Invalid FEN position — check rank counts and pieces.' };
    }
  }

  // 2. Try PGN (supports full headers or bare movetext like "1. e4 e5 2. Nf3 Nc6")
  try {
    const parser = new Chess();
    parser.loadPgn(text);
    const headers = parser.header();
    const startFen = headers.FEN && headers.FEN !== new Chess().fen() ? headers.FEN : undefined;
    const replay = new Chess(startFen);
    const verboseHistory = parser.history({ verbose: true });
    const moves: MoveRecord[] = [];

    for (let i = 0; i < verboseHistory.length; i++) {
      const h = verboseHistory[i];
      const applied = replay.move({
        from: h.from,
        to: h.to,
        promotion: h.promotion,
      });
      if (!applied) break;
      moves.push({
        ply: i + 1,
        moveNumber: Math.floor(i / 2) + 1,
        color: applied.color as PieceColor,
        from: applied.from as Square,
        to: applied.to as Square,
        piece: applied.piece as PieceType,
        captured: applied.captured as PieceType | undefined,
        promotion: applied.promotion as PromotionPiece | undefined,
        san: applied.san,
        flags: applied.flags,
        fenAfter: replay.fen(),
        isCheck: replay.inCheck(),
        isCheckmate: replay.isCheckmate(),
        isCastle: applied.flags.includes('k')
          ? 'kingside'
          : applied.flags.includes('q')
            ? 'queenside'
            : null,
        isEnPassant: applied.flags.includes('e'),
      });
    }

    let result: GameResult | null = null;
    if (replay.isCheckmate()) {
      result = { winner: replay.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
    } else if (replay.isDraw()) {
      result = { winner: 'draw', reason: 'stalemate' };
    } else if (headers.Result === '1-0') {
      result = { winner: 'w', reason: 'resignation' };
    } else if (headers.Result === '0-1') {
      result = { winner: 'b', reason: 'resignation' };
    } else if (headers.Result === '1/2-1/2') {
      result = { winner: 'draw', reason: 'draw-agreement' };
    }

    const foundOpening = !startFen ? detectOpening(moves.map((m) => m.san)) : null;
    return {
      ok: true,
      data: {
        startFen,
        whiteName: headers.White && headers.White !== '?' ? headers.White : 'White',
        blackName: headers.Black && headers.Black !== '?' ? headers.Black : 'Black',
        moves,
        result,
        opening: headers.Opening || foundOpening?.name || (startFen ? 'Custom Position' : null),
        eco: headers.ECO || foundOpening?.eco || (startFen ? 'FEN' : null),
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse PGN or FEN — check move notation and try again.' };
  }
}
