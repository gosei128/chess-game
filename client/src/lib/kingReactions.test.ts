import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { toMoveRecord } from '@arcade-chess/shared';
import { kingCue } from './kingReactions';
import { StockfishClient } from './stockfishClient';

function game(...san: string[]) {
  const chess = new Chess();
  return san.map((move, index) => toMoveRecord(chess.move(move), index + 1, chess));
}

describe('King', () => {
  it('waits for White and opens for Black', () => {
    expect(kingCue([], 'w', null)).toBeNull();
    expect(kingCue([], 'b', null)?.clip).toBe('thinking');
    expect(kingCue(game('e4'), 'w', null)?.clip).toBe('thinking');
  });

  it('preserves the pawn reaction on a fast reply, then escalates another capture', () => {
    const moves = game('e4', 'd5', 'exd5', 'e6', 'dxe6');
    expect(kingCue(moves.slice(0, 3), 'w', null)?.clip).toBe('pawn');
    expect(kingCue(moves.slice(0, 4), 'w', null)).toBeNull();
    expect(kingCue(moves, 'w', null)?.clip).toBe('streak');
    expect(kingCue(moves.slice(0, 3), 'b', null)?.clip).toBe('laugh');
  });

  it('distinguishes material losses, checks and a final checkmate', () => {
    const moves = game('e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#');
    const last = moves[moves.length - 1];
    expect(kingCue(moves, 'w', { winner: 'w', reason: 'checkmate' })?.clip).toBe('mate');
    expect(kingCue(moves, 'b', { winner: 'w', reason: 'checkmate' })?.clip).toBe('laugh');
    expect(kingCue(game('e4', 'd5', 'Bb5+'), 'w', null)?.clip).toBe('check');
    for (const captured of ['q', 'r', 'b', 'n'] as const) {
      const move = { ...last, captured, isCheck: false, isCheckmate: false };
      expect(kingCue([move], 'w', null)?.clip).toBe(captured === 'q' ? 'queen' : 'rook');
    }
  });

  it('keeps the Master and Grandmaster searches separate for the same position', async () => {
    const searches: string[] = [];
    let emit: (text: string) => void;
    const engine = new StockfishClient({
      onLine: (subscriber) => { emit = subscriber; },
      terminate: () => {},
      send: (command) => {
        if (command === 'uci') emit('uciok');
        if (command === 'isready') emit('readyok');
        if (command.startsWith('go depth')) {
          searches.push(command);
          emit('bestmove e2e4');
        }
      },
    }, { depth: 12 });
    try {
      const fen = new Chess().fen();
      await engine.evaluatePosition(fen, 7);
      await engine.evaluatePosition(fen);
      await engine.evaluatePosition(fen, 7);
      expect(searches).toEqual(['go depth 7 movetime 450', 'go depth 12 movetime 450']);
    } finally {
      engine.terminate();
    }
  });
});
