import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { toMoveRecord } from '@arcade-chess/shared';
import { createKingCommentary, kingCue, kingVoices, performances } from './kingReactions';
import { speechFrame } from './kingSpeech';
import { readFileSync } from 'node:fs';
import { StockfishClient } from './stockfishClient';

function game(...san: string[]) {
  const chess = new Chess();
  return san.map((move, index) => toMoveRecord(chess.move(move), index + 1, chess));
}

describe('King', () => {
  it('ships matched audio and Rive frames for all 16 lines', () => {
    expect(kingVoices).toHaveLength(16);
    for (const key of kingVoices) {
      const bytes = readFileSync(new URL(`../../public/king/voice/${key}.mp3`, import.meta.url));
      expect(bytes.length).toBeGreaterThan(1000);
      expect(bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 0xff).toBe(true);
      const sheet = readFileSync(new URL(`../../public/king/speech/${key}.webp`, import.meta.url));
      expect(sheet.toString('ascii', 8, 16)).toBe('WEBPVP8X');
      expect(sheet.readUIntLE(24, 3) + 1).toBe(8 * 224);
      expect(sheet.readUIntLE(27, 3) + 1).toBe(Math.ceil(performances[key][1] / 8) * 210);
      expect(speechFrame(key, -0.04)).toBe(0);
      expect(speechFrame(key, 0.51)).toBe(15);
      expect(speechFrame(key, 10)).toBe(performances[key][1] - 1);
    }
  });

  it('matches speech to the speaker and gives each result its own line', () => {
    expect(kingCue([], 'b', null)?.voice).toBe('open');
    expect(kingCue(game('e4'), 'w', null)?.voice).toBe('think');
    const check = game('e4', 'd5', 'Bb5+');
    expect(kingCue(check, 'w', null)?.voice).toBe('crown');
    expect(kingCue(check, 'b', null)?.voice).toBe('check');
    const trade = game('e4', 'd5', 'exd5', 'e6', 'dxe6');
    expect(kingCue(trade.slice(0, 3), 'b', null)?.voice).toBe('take');
    expect(kingCue(trade, 'w', null)?.voice).toBe('streak');
    expect(kingCue(trade, 'w', { winner: 'w', reason: 'checkmate' })?.voice).toBe('mate');
    expect(kingCue(trade, 'w', { winner: 'b', reason: 'checkmate' })?.voice).toBe('win');
    expect(kingCue(trade, 'w', { winner: 'draw', reason: 'draw-agreement' })?.voice).toBe('draw');
    expect(kingCue(trade, 'w', { winner: 'w', reason: 'forfeit' })?.voice).toBe('loss');
  });

  it('skips rapid, muted, repeated and rewound commentary without queuing it', () => {
    const speak = createKingCommentary();
    expect(speak(0, 'start', 0)).toBe('start');
    expect(speak(1, 'think', 300)).toBeUndefined();
    expect(speak(3, 'think', 6000)).toBe('think');
    expect(speak(5, 'think', 13000)).toBeUndefined();
    expect(speak(7, 'queen', 14000)).toBe('queen');
    expect(speak(8, undefined, 16000)).toBeUndefined();
    expect(speak(8, 'take', 16500)).toBeUndefined();
    expect(speak(6, 'check', 17000)).toBeUndefined();
    expect(speak(7, 'streak', 19000)).toBe('streak');
    expect(speak(9, 'think', 30000)).toBe('think');
  });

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
    const names = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
    for (const captured of ['q', 'r', 'b', 'n', 'p'] as const) {
      const move = { ...last, captured, isCheck: false, isCheckmate: false };
      expect(kingCue([move], 'w', null)?.voice).toBe(names[captured]);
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
