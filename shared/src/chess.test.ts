import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  computeCapturedSummary,
  findCheckmateAttacker,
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

  it('identifies direct, promotion, and discovered checkmate attackers', () => {
    // 1. Direct Queen mate (Scholar's mate: Qxf7#)
    const scholars = new Chess();
    scholars.move('e4');
    scholars.move('e5');
    scholars.move('Bc4');
    scholars.move('Nc6');
    scholars.move('Qh5');
    scholars.move('Nf6');
    const qm = scholars.move('Qxf7#');
    expect(scholars.isCheckmate()).toBe(true);
    expect(
      findCheckmateAttacker(scholars, 'w', 'e8', { to: qm.to as 'f7', piece: 'q' }),
    ).toEqual({ square: 'f7', piece: 'q' });

    // 2. Direct Rook back-rank mate (Rd8#)
    const backRank = new Chess('6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1');
    const rm = backRank.move('Rd8#');
    expect(backRank.isCheckmate()).toBe(true);
    expect(
      findCheckmateAttacker(backRank, 'w', 'g8', { to: rm.to as 'd8', piece: 'r' }),
    ).toEqual({ square: 'd8', piece: 'r' });

    // 3. Smothered Knight mate (Nf7#)
    const smothered = new Chess('6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1');
    expect(smothered.isCheckmate()).toBe(true);
    expect(
      findCheckmateAttacker(smothered, 'w', 'h8', { to: 'f7', piece: 'n' }),
    ).toEqual({ square: 'f7', piece: 'n' });

    // 4. Promotion to Queen mate uses the promoted piece type
    const promo = new Chess('5k2/3P1P2/5K2/8/8/8/8/8 w - - 0 1');
    const pm = promo.move({ from: 'd7', to: 'd8', promotion: 'q' });
    expect(promo.isCheckmate()).toBe(true);
    expect(
      findCheckmateAttacker(promo, 'w', 'f8', {
        to: pm.to as 'd8',
        piece: 'p',
        promotion: 'q',
      }),
    ).toEqual({ square: 'd8', piece: 'q' });

    // 5. Discovered mate: Knight moves away uncovering Rook on e1 checking e8
    const discovered = new Chess('3rkr2/3p1p2/8/8/8/8/4N3/4R1K1 w - - 0 1');
    const dm = discovered.move('Nd4');
    expect(discovered.isCheckmate()).toBe(true);
    expect(
      findCheckmateAttacker(discovered, 'w', 'e8', { to: dm.to as 'd4', piece: 'n' }),
    ).toEqual({ square: 'e1', piece: 'r' });
  });
});
