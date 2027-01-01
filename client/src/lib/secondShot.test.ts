import { describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { findSecondShot, scanSecondShot, type ShotHistory } from './secondShot';

const battery = '6k1/5p1p/5Qp1/8/8/8/1B3PPP/6K1 w - - 0 1';
function history(line: string[], startFen?: string): ShotHistory {
  const game = new Chess(startFen);
  return { startFen, player: game.turn(), moves: line.map(san => {
    const { from, to, promotion } = game.move(san);
    return { from, to, promotion: promotion as ShotHistory['moves'][number]['promotion'] };
  }) };
}

describe('Second Shot', () => {
  it('keeps the pre-move position for a non-mating check without modifying the game', () => {
    const input = history(['Qxf7+'], battery);
    const before = structuredClone(input);
    const shot = findSecondShot(input)!;
    expect(input).toEqual(before);
    expect(shot).toMatchObject({ fen: battery, original: 'Qxf7+', moveNumber: 1 });
    const game = new Chess(shot.fen);
    expect(game.move(shot.finish).san).toMatch(/#$/);
    expect(game.isCheckmate()).toBe(true);
  });

  it.each(['Qd8#','Qg7#','Qh8#'])('ignores a delivered mate with %s', san => {
    expect(findSecondShot(history([san], battery))).toBeNull();
  });

  it('returns only the latest missed mate for Black', () => {
    const input = history(['f3','e5','g4','Nc6','a3','a6']);
    expect(findSecondShot(input)).toBeNull();
    expect(findSecondShot({...input, player:'b'})).toMatchObject({
      moveNumber:3, original:'a6', finish:{from:'d8',to:'h4'},
    });
  });

  it('preserves underpromotion and the starting move number', () => {
    const input = history(['f8=N'], '7k/5P2/6K1/8/8/8/8/8 w - - 0 26');
    const shot = findSecondShot(input)!;
    expect(shot).toMatchObject({ originalUci: 'f7f8n', moveNumber: 26 });
    expect(['q','r']).toContain(shot.finish.promotion);
  });

  it('discards late replies after rematch and tolerates worker startup failure', () => {
    const accept = vi.fn();
    const worker = { terminate: vi.fn(), postMessage: vi.fn(), onmessage: vi.fn() };
    try {
      vi.stubGlobal('Worker', class { constructor() { return worker; } });
      const cancel = scanSecondShot(history([]), accept);
      cancel();
      worker.onmessage({data:null});
      expect(worker.terminate).toHaveBeenCalledOnce();
      vi.stubGlobal('Worker', undefined);
      scanSecondShot(history([]), accept);
      expect(accept).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
