import { Chess, type Move } from 'chess.js';
import {
  detectKnightForkTargets,
  evaluatePuzzleGoal,
  getOpenGoalReplyMove,
  MATE_LESSONS,
  OPENING_LESSONS,
  OPEN_GOAL_PUZZLES,
  TACTICAL_PUZZLES,
  solvesPuzzleStep,
  type PieceColor,
  type QuestId,
} from '@arcade-chess/shared';

// A proof contains the complete UCI line, including authored/engine replies. Replay
// from the catalogue position, never a client-supplied board or reward amount.
export function verifySolution(id: string, moves: unknown) {
  if (!Array.isArray(moves)) return null;

  const openGoal = OPEN_GOAL_PUZZLES.find(p => p.id === id);
  if (openGoal && openGoal.goal) {
    if (moves.length === 0 || moves.length > openGoal.goal.maxMoves * 2) return null;
    const game = new Chess(openGoal.fen);
    const replayed: string[] = [];
    for (let i = 0; i < moves.length; i++) {
      const uci = moves[i];
      if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
      if (game.turn() !== openGoal.orientation) {
        const expectedReply = getOpenGoalReplyMove(openGoal, replayed);
        if (!expectedReply || uci !== expectedReply) return null;
      }
      try {
        const applied = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        if (!applied || applied.lan !== uci) return null;
      } catch {
        return null;
      }
      replayed.push(uci);
    }
    return evaluatePuzzleGoal(openGoal, replayed).status === 'solved' ? openGoal : null;
  }

  const tactic = TACTICAL_PUZZLES.find(p => p.id === id);
  const lesson = MATE_LESSONS.find(p => 'mate-' + p.id === id)
    ?? OPENING_LESSONS.find(p => 'opening-' + p.id === id);
  const puzzle = tactic ?? lesson;
  const line = tactic?.line ?? lesson?.steps.map(s => s.uci);
  if (!puzzle || !line || moves.length !== line.length) return null;
  const game = new Chess('fen' in puzzle ? puzzle.fen : undefined);
  for (const [i, expected] of line.entries()) {
    const uci = moves[i];
    if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
    if (tactic ? !solvesPuzzleStep(tactic, i, game, uci) : uci !== expected) return null;
    try {
      if (game.move(uci).lan !== uci) return null;
    } catch {
      return null;
    }
  }
  return puzzle;
}

export function matchEvents(history: Move[], color: PieceColor, won: boolean) {
  const counts: Partial<Record<QuestId, number>> = {};
  if (won) counts['arena-victor'] = 1;
  let turns = 0;
  for (const move of history) {
    if (move.color !== color) continue;
    turns++;
    if (move.captured) counts['piece-hunter'] = (counts['piece-hunter'] ?? 0) + 1;
    if (turns <= 10 && (move.isKingsideCastle() || move.isQueensideCastle())) counts['castle-early'] = 1;
    if (move.piece !== 'n' || counts['knight-fork']) continue;
    if (detectKnightForkTargets(new Chess(move.after), move.to, color).length) {
      counts['knight-fork'] = 1;
    }
  }
  return counts;
}

export function completedOpening(id: string | null | undefined, color: PieceColor, history: Move[]) {
  const opening = OPENING_LESSONS.find(o => o.id === id && o.side === color);
  return opening?.steps.every((s, i) => history[i]?.lan === s.uci) ? opening.id : null;
}
