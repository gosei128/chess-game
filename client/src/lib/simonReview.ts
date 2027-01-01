import { Chess, type Move } from 'chess.js';
import { PIECE_VALUES, type MoveRecord, type PieceColor, type PromotionPiece } from '@arcade-chess/shared';
import { PIECE_DISPLAY_NAMES } from './boardArrows';
import type { MoveQuality } from './moveQuality';
import type { PositionEval } from './pgn';

export type HighlightKind = 'good' | 'missed' | 'mistake';
type Choice = Pick<MoveRecord, 'from' | 'to' | 'promotion'>;
export interface Highlight {
  kind: HighlightKind;
  ply: number;
  move: MoveRecord;
  message: string;
  solution?: Choice & { san: string };
  threat?: Choice;
}

function sameMove(a: Choice, b: Choice) {
  return a.from === b.from && a.to === b.to && a.promotion === b.promotion;
}

function choice(m: Move) {
  return { from: m.from, to: m.to, promotion: m.promotion as PromotionPiece | undefined, san: m.san };
}

export function solvesHighlight(highlight: Highlight, attempt: Choice & { isCheckmate: boolean }) {
  return attempt.isCheckmate || Boolean(highlight.solution && sameMove(highlight.solution, attempt));
}

// Always validate engine suggestions in their own position. In particular, a
// reply after a mistake cannot be used as the answer on the previous board.
function candidate(board: Chess, ev: PositionEval) {
  const best = ev.bestMove;
  if (!best) return undefined;
  const moves = board.moves({ square: best.from, verbose: true });
  return moves.find(m => m.to === best.to && (!m.promotion || m.promotion === (best.promotion ?? 'q')));
}

function winsMaterial(m: Move) {
  if (!m.captured) return false;
  if (PIECE_VALUES[m.captured] > PIECE_VALUES[m.piece]) return true;
  return !new Chess(m.after).moves({ verbose: true }).some(reply => reply.to === m.to && reply.captured);
}

const piece = (p: keyof typeof PIECE_DISPLAY_NAMES) => PIECE_DISPLAY_NAMES[p].toLowerCase();

function praise(m: MoveRecord, after: Chess) {
  if (m.isCheckmate) return 'Checkmate! Your ' + piece(m.promotion ?? m.piece) + ' on ' + m.to + ' left their king no escape.';
  const targets = after.board().flat().filter(p => p && p.color !== m.color &&
    ['k', 'q', 'r'].includes(p.type) && after.attackers(p.square, m.color).includes(m.to));
  if (targets.length >= 2) {
    return 'A royal fork! Your ' + piece(m.promotion ?? m.piece) + ' attacks ' + targets[0]!.square + ' and ' + targets[1]!.square + ' at once.';
  }
  if (m.promotion) return 'From pawn to ' + piece(m.promotion) + '! You made it all the way to ' + m.to + '.';
  if (m.isCastle) return 'Two pieces, one move! Your king has tucked away and your rook is closer to the center.';
  if (m.captured) return 'Nicely spotted! Your ' + piece(m.piece) + ' took their ' + piece(m.captured) + (m.isCheck ? ' with check.' : ' on ' + m.to + '.');
  if (m.isCheck) return 'Check! Your opponent has to deal with the threat to their king first.';
  return 'Sharp play. ' + m.san + ' was one of your strongest moves.';
}

export function buildSimonHighlights(
  moves: readonly MoveRecord[], player: PieceColor, evals: readonly PositionEval[],
  grades: Record<number, MoveQuality>, startFen?: string,
): Highlight[] {
  if (evals.length !== moves.length + 1) return [];
  const highlights: Highlight[] = [];
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    if (move.color !== player) continue;
    const ply = i + 1;
    const grade = grades[move.ply];
    const before = new Chess(i ? moves[i - 1].fenAfter : startFen);
    const after = new Chess(move.fenAfter);
    const loss = (evals[i].scoreCp - evals[ply].scoreCp) * (player === 'w' ? 1 : -1);
    const best = candidate(before, evals[i]);
    const alternative = best && !sameMove(choice(best), move) ? best : undefined;
    const reply = candidate(after, evals[ply]);
    const mateReply = reply?.san.endsWith('#') ? reply : undefined;
    const dropped = loss >= 110 || grade === 'blunder' || grade === 'mistake';
    const missedMate = alternative?.san.endsWith('#');
    if (!move.isCheckmate && alternative && (missedMate ||
      (dropped && !mateReply && (winsMaterial(alternative) || alternative.promotion)))) {
      const message = missedMate ? 'One move could have ended the game. Can you find checkmate?'
        : alternative.promotion ? 'Your pawn was one step from promotion. Can you get it there?'
        : 'Their ' + piece(alternative.captured!) + ' was within reach. Which piece could have taken it?';
      highlights.push({ kind: 'missed', ply, move, message, solution: choice(alternative) });
    } else if (!move.isCheckmate && alternative && (dropped || mateReply)) {
      const message = mateReply ? 'Your opponent could play ' + mateReply.san + ' for checkmate. How can you stop it?'
        : reply?.captured && winsMaterial(reply) && !reply.isEnPassant()
          ? 'Your ' + piece(reply.captured) + ' on ' + reply.to + ' is in trouble. ' + reply.san + ' wins material.'
        : reply?.captured ? 'After ' + move.san + ', ' + reply.san + ' takes your ' + piece(reply.captured) + (reply.san.endsWith('+') ? ' with check.' : '.')
        : reply?.san.endsWith('+') ? 'That lets ' + reply.san + ' put your king in check. Try another move.'
        : reply ? 'After ' + move.san + ', your opponent can answer with ' + reply.san + '. Let’s look for a stronger line.'
        : 'You gave up ground with ' + move.san + '. Let’s look for a stronger move.';
      highlights.push({ kind: 'mistake', ply, move, message, solution: choice(alternative), threat: reply && choice(reply) });
    } else if (move.isCheckmate || (!dropped && (grade === 'brilliant' || grade === 'excellent' ||
      (loss <= 20 && (move.captured || move.isCastle || move.promotion || (move.isCheck && !alternative)))))) {
      highlights.push({ kind: 'good', ply, move, message: praise(move, after) });
    }
  }
  return highlights;
}
