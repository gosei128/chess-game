import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { toMoveRecord } from '@arcade-chess/shared';
import {
  annotations,
  classifyMoveFromEvals,
  isSacrificeMove,
  parseUciInfoLine,
  scoreToWinPercent,
  type EngineScore,
  type PositionEval,
} from './moveQuality';
import { StockfishClient, type UciTransport } from './stockfishClient';

function playLine(line: string, startFen?: string) {
  const game = new Chess(startFen);
  const tokens = line.trim().split(/\s+/);
  let fenBefore = game.fen();
  let lastRecord = null;
  for (let i = 0; i < tokens.length; i++) {
    fenBefore = game.fen();
    const m = game.move(tokens[i]);
    if (!m) throw new Error(`Illegal move ${tokens[i]} in line "${line}"`);
    lastRecord = toMoveRecord(m, i + 1, game);
  }
  return { fenBefore, move: lastRecord! };
}

function makeEval(
  fen: string,
  bestMove: string,
  bestScore: EngineScore,
  second?: { bestMove: string; score: EngineScore },
): PositionEval {
  const lines = [{ multipv: 1, depth: 14, score: bestScore, bestMove, pv: [bestMove] }];
  if (second) {
    lines.push({ multipv: 2, depth: 14, score: second.score, bestMove: second.bestMove, pv: [second.bestMove] });
  }
  return { fen, depth: 14, lines };
}

function createNodeStockfishTransport(): UciTransport {
  const require = createRequire(import.meta.url);
  const stockfishFactory = require('stockfish') as (
    flavor: string,
    onMessage: (line: string) => void,
  ) => { processCommand: (cmd: string) => void; terminate: () => void };

  let listener: ((line: string) => void) | null = null;
  const engine = stockfishFactory('lite-single', (raw) => {
    for (const line of String(raw).split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed && listener) listener(trimmed);
    }
  });

  return {
    send(command: string) {
      engine.processCommand(command);
    },
    onLine(fn) {
      listener = fn;
    },
    terminate() {
      listener = null;
      engine.terminate();
    },
  };
}

describe('UCI parsing and Win% math', () => {
  it('converts centipawns and mates to expected win percentages', () => {
    expect(scoreToWinPercent({ type: 'cp', value: 0 })).toBeCloseTo(50, 2);
    expect(scoreToWinPercent({ type: 'mate', value: 2 })).toBe(100);
    expect(scoreToWinPercent({ type: 'mate', value: -2 })).toBe(0);
    // Dropping from +900 to +700 is only a small win% drop (both overwhelmingly winning).
    const dropWhenCrushing =
      scoreToWinPercent({ type: 'cp', value: 900 }) - scoreToWinPercent({ type: 'cp', value: 700 });
    expect(dropWhenCrushing).toBeLessThan(5);
    // Dropping from +100 to -100 is a major swing.
    const dropWhenEven =
      scoreToWinPercent({ type: 'cp', value: 100 }) - scoreToWinPercent({ type: 'cp', value: -100 });
    expect(dropWhenEven).toBeGreaterThan(15);
  });

  it('parses exact UCI info lines and ignores aspiration bounds', () => {
    const parsed = parseUciInfoLine(
      'info depth 14 seldepth 21 multipv 2 score cp -142 nodes 50000 pv e7e5 g1f3 b8c6',
    );
    expect(parsed).toEqual({
      depth: 14,
      multipv: 2,
      score: { type: 'cp', value: -142 },
      bestMove: 'e7e5',
      pv: ['e7e5', 'g1f3', 'b8c6'],
    });

    expect(
      parseUciInfoLine('info depth 14 multipv 1 score cp 50 lowerbound pv e2e4'),
    ).toBeNull();
    expect(
      parseUciInfoLine('info depth 12 multipv 1 score mate -3 pv h8g8 f7h6'),
    ).toMatchObject({ score: { type: 'mate', value: -3 }, bestMove: 'h8g8' });
  });

  it('defines labels and symbols for all 7 move qualities', () => {
    expect(Object.keys(annotations)).toEqual([
      'brilliant',
      'best',
      'excellent',
      'good',
      'inaccuracy',
      'mistake',
      'blunder',
    ]);
  });
});

describe('7-tier move classification from Stockfish evaluations', () => {
  it('classifies Best, Excellent, Good, Inaccuracy, Mistake, and Blunder by Win% drop', () => {
    const { fenBefore, move } = playLine('e4');
    // Best: exact engine top move even with minor horizon noise.
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'e2e4', { type: 'cp', value: 35 }),
        makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: -15 }),
      ),
    ).toBe('best');

    // Excellent: ~1.5% win loss (non-#1 move).
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'd2d4', { type: 'cp', value: 30 }),
        makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: -12 }),
      ),
    ).toBe('excellent');

    // Good: ~3.7% win loss.
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'd2d4', { type: 'cp', value: 40 }),
        makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: 0 }),
      ),
    ).toBe('good');

    // Inaccuracy: ~7.5% win loss.
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'd2d4', { type: 'cp', value: 40 }),
        makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: 42 }),
      ),
    ).toBe('inaccuracy');

    // Mistake: ~14% win loss.
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'd2d4', { type: 'cp', value: 40 }),
        makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: 115 }),
      ),
    ).toBe('mistake');

    // Blunder: >20% win loss.
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'd2d4', { type: 'cp', value: 40 }),
        makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: 240 }),
      ),
    ).toBe('blunder');
  });

  it('does not call a small slip while up +9 a blunder', () => {
    const { fenBefore, move } = playLine('e4');
    const grade = classifyMoveFromEvals(
      fenBefore,
      move,
      makeEval(fenBefore, 'd2d4', { type: 'cp', value: 900 }),
      makeEval(move.fenAfter, 'e7e5', { type: 'cp', value: -700 }),
    );
    expect(grade).toBe('good');
  });

  it('detects Brilliant only on genuine sacrifices that outperform alternatives', () => {
    const voltFen = '5r1k/pp4pp/3p4/4N3/2Q5/8/Pq3PPP/6K1 w - - 0 1';
    const { fenBefore, move } = playLine('Nf7+', voltFen);
    expect(isSacrificeMove(move)).toBe(true);

    // Brilliant when Nf7+ beats second-best clearly.
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'e5f7', { type: 'mate', value: 4 }, { bestMove: 'e5d3', score: { type: 'cp', value: -550 } }),
        makeEval(move.fenAfter, 'h8g8', { type: 'mate', value: -3 }),
      ),
    ).toBe('brilliant');

    // Not Brilliant if the position was already trivially won with another move (+800).
    expect(
      classifyMoveFromEvals(
        fenBefore,
        move,
        makeEval(fenBefore, 'e5f7', { type: 'mate', value: 4 }, { bestMove: 'e5d3', score: { type: 'cp', value: 800 } }),
        makeEval(move.fenAfter, 'h8g8', { type: 'mate', value: -3 }),
      ),
    ).toBe('best');
  });

  it('does not flag routine equal exchanges as sacrifices', () => {
    const { move } = playLine('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6');
    expect(isSacrificeMove(move)).toBe(false);
  });
});

describe('Stockfish 19 lite-single live engine integration', () => {
  let client: StockfishClient;

  beforeAll(() => {
    client = new StockfishClient(createNodeStockfishTransport(), {
      depth: 13,
      movetimeMs: 600,
    });
  });

  afterAll(() => {
    client.terminate();
  });

  it('detects the Volt smothered-mate knight sacrifice as Brilliant', async () => {
    const voltFen = '5r1k/pp4pp/3p4/4N3/2Q5/8/Pq3PPP/6K1 w - - 0 1';
    const { fenBefore, move } = playLine('Nf7+', voltFen);
    expect(await client.gradeMove(fenBefore, move)).toBe('brilliant');
  }, 15000);

  it('detects a classic Greek Gift Bxh7+ sacrifice as Brilliant', async () => {
    // Equal-material Greek Gift setup: White has Bd3, Nf3, Qd1 against Black's castled king.
    const greekGiftFen = 'r1bq1rk1/pppn1ppp/1b2p3/3pP3/3P4/2PB1N2/PP3PPP/R1BQK2R w KQ - 0 9';
    const { fenBefore, move } = playLine('Bxh7+', greekGiftFen);
    expect(isSacrificeMove(move)).toBe(true);
    expect(await client.gradeMove(fenBefore, move)).toBe('brilliant');
  }, 15000);

  it('detects Fool’s Mate setup and hanging a queen as Blunders', async () => {
    const fools = playLine('f3 e5 g4');
    expect(await client.gradeMove(fools.fenBefore, fools.move)).toBe('blunder');

    const hungQueen = playLine('e4 e5 Qh5 Nc6 Qg6');
    expect(await client.gradeMove(hungQueen.fenBefore, hungQueen.move)).toBe('blunder');
  }, 15000);

  it('grades strong opening moves as Best/Excellent and checkmate as Best', async () => {
    const e4 = playLine('e4');
    expect(['best', 'excellent']).toContain(await client.gradeMove(DEFAULT_POSITION, e4.move));

    const mate = playLine('f3 e5 g4 Qh4#');
    expect(await client.gradeMove(mate.fenBefore, mate.move)).toBe('best');
  }, 15000);
});
