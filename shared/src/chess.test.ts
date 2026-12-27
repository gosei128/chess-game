import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  computeCapturedSummary,
  findKingSquare,
  getBoardSquares,
  getPieceAssetPath,
  gridCoordsToSquare,
  isLightSquare,
  isPromotionMove,
  squareToGridCoords,
  toMoveRecord,
} from './chess.js';

describe('shared chess helpers', () => {
  it('generates 64 ordered board squares for white and black orientations', () => {
    const whiteSquares = getBoardSquares('w');
    expect(whiteSquares).toHaveLength(64);
    expect(whiteSquares[0]).toBe('a8');
    expect(whiteSquares[7]).toBe('h8');
    expect(whiteSquares[56]).toBe('a1');
    expect(whiteSquares[63]).toBe('h1');

    const blackSquares = getBoardSquares('b');
    expect(blackSquares).toHaveLength(64);
    expect(blackSquares[0]).toBe('h1');
    expect(blackSquares[63]).toBe('a8');
  });

  it('correctly identifies light and dark squares', () => {
    expect(isLightSquare('a8')).toBe(true);
    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('h8')).toBe(false);
  });

  it('maps grid coords symmetrically for both orientations', () => {
    for (const orientation of ['w', 'b'] as const) {
      for (const sq of getBoardSquares(orientation)) {
        const { row, col } = squareToGridCoords(sq, orientation);
        expect(gridCoordsToSquare(row, col, orientation)).toBe(sq);
      }
    }
  });

  it('detects promotion moves and builds asset paths', () => {
    const chess = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(isPromotionMove(chess, 'a7', 'a8')).toBe(true);
    expect(isPromotionMove(chess, 'e1', 'e2')).toBe(false);
    expect(getPieceAssetPath('w', 'q')).toBe('/pieces/cburnett/wQ.svg');
    expect(getPieceAssetPath('b', 'n', 'neo')).toBe('/pieces/neo/bN.svg');
  });

  it('tracks captured pieces, material diff, and checkmate metadata', () => {
    const chess = new Chess();
    chess.move('e4');
    chess.move('d5');
    const capMove = chess.move('exd5');
    const summary = computeCapturedSummary(chess);

    expect(summary.capturedByWhite).toEqual(['p']);
    expect(summary.capturedByBlack).toEqual([]);
    expect(summary.materialDiff).toBe(1);

    const record = toMoveRecord(capMove, 3, chess);
    expect(record.captured).toBe('p');
    expect(record.moveNumber).toBe(2);
    expect(findKingSquare(chess, 'w')).toBe('e1');
    expect(findKingSquare(chess, 'b')).toBe('e8');
  });
});
