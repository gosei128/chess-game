import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { toMoveRecord, type PieceColor } from '@arcade-chess/shared';
import { buildSimonHighlights, solvesHighlight } from './simonReview';
import { toWhitePerspectiveEval } from './stockfishClient';
import type { PositionEval } from './pgn';

function review(startFen: string, san: string, player: PieceColor,
  bestMove: PositionEval['bestMove'], scoreCp: number, reply?: PositionEval['bestMove']) {
  const game = new Chess(startFen);
  const move = toMoveRecord(game.move(san), 1, game);
  return buildSimonHighlights([move], player, [
    { scoreCp: 0, mateIn: null, bestMove },
    { scoreCp, mateIn: null, bestMove: reply },
  ], {}, startFen);
}

describe('King Simon’s match highlights', () => {
  const freeQueen = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
  const take = { from: 'd1', to: 'd5' } as const;
  it('praises the player’s capture and skips the opponent’s moves', () => {
    const [good] = review(freeQueen, 'Rxd5', 'w', take, 0);
    expect(good.kind).toBe('good');
    expect(good.message).toContain('queen');
    expect(review(freeQueen, 'Rxd5', 'b', take, 0)).toEqual([]);
  });
  it('offers a real alternative on the pre-move board', () => {
    const [miss] = review(freeQueen, 'Rd2', 'w', take, -900);
    expect(miss.kind).toBe('missed');
    expect(miss.solution?.san).toBe('Rxd5');
    expect(solvesHighlight(miss, { ...take, isCheckmate: false })).toBe(true);
    expect(solvesHighlight(miss, { from: 'd1', to: 'd2', isCheckmate: false })).toBe(false);
  });
  it('identifies a missed mate and accepts any checkmating reply', () => {
    const game = new Chess();
    for (const san of ['e4','e5','Bc4','Nc6','Qh5','Nf6']) game.move(san);
    const [miss] = review(game.fen(), 'a3', 'w', { from: 'h5', to: 'f7' }, 0);
    expect(miss.kind).toBe('missed');
    expect(miss.solution?.san).toBe('Qxf7#');
    expect(solvesHighlight(miss, { from: 'a1', to: 'a2', isCheckmate: true })).toBe(true);
    expect(review(game.fen(), 'Qxf7#', 'w', null, 99999)[0].kind).toBe('good');
  });
  it('names both targets when the knight forks the queen and king', () => {
    const fen = '2q1k3/8/8/5N2/8/8/8/4K3 w - - 0 1';
    const [fork] = review(fen, 'Nd6+', 'w', { from: 'f5', to: 'd6' }, 0);
    expect(fork.kind).toBe('good');
    expect(fork.message).toMatch(/fork.*c8.*e8/);
  });
  it('warns of the actual mating threat and keeps the defensive move separate', () => {
    const game = new Chess();
    game.move('f3');
    game.move('e5');
    const [mistake] = review(game.fen(), 'g4', 'w', { from: 'e2', to: 'e4' }, -99999,
      { from: 'd8', to: 'h4' });
    expect(mistake.kind).toBe('mistake');
    expect(mistake.message).toContain('Qh4#');
    expect(mistake.solution?.san).toBe('e4');
    expect(mistake.threat?.to).toBe('h4');
  });
  it('uses Black’s perspective and shows the legal punishment on the post-move board', () => {
    const fen = '4k3/8/8/8/7q/8/8/3RK3 b - - 0 1';
    const [mistake] = review(fen, 'Qd4', 'b', { from: 'h4', to: 'h2' }, 800, { from: 'd1', to: 'd4' });
    expect(mistake.kind).toBe('mistake');
    expect(mistake.message).toContain('Rxd4');
    expect(mistake.threat?.to).toBe('d4');
    expect(review(fen, 'Qd4', 'b', { from: 'h4', to: 'h2' }, -800)).toEqual([]);
  });
  it('keeps underpromotions distinct and rejects unusable recommendations', () => {
    const fen = '8/3P4/8/4k3/8/8/8/K7 w - - 0 1';
    const ev = toWhitePerspectiveEval(fen, { fen, depth: 8, lines: [
      { depth: 8, multipv: 1, score: { type: 'cp', value: 200 }, pv: ['d7d8n'], bestMove: 'd7d8n' },
    ] });
    const [miss] = review(fen, 'Ka2', 'w', ev.bestMove, -240);
    expect(miss.solution?.promotion).toBe('n');
    expect(solvesHighlight(miss, { from: 'd7', to: 'd8', promotion: 'q', isCheckmate: false })).toBe(false);
    expect(review(fen, 'Ka2', 'w', take, -240)).toEqual([]);
    expect(review(fen, 'Ka2', 'w', null, -240)).toEqual([]);
  });
});
