import { describe, expect, it } from 'vitest';
import { checkmateLabel, getFinisherForPiece } from './checkmateScene';

describe('Royal Ribbon result', () => {
  it('uses the winning side and the attacking piece, independent of orientation', () => {
    expect(checkmateLabel('w', 'q')).toBe('WHITE WINS  ·  ROYAL STRIKE');
    expect(checkmateLabel('b', 'b')).toBe('BLACK WINS  ·  RADIANT SMITE');
    expect(checkmateLabel('b', 'p')).toBe('BLACK WINS  ·  GIANT-SLAYER');
  });
});

describe('getFinisherForPiece', () => {
  it('maps every chess piece type to its dedicated checkmate finisher', () => {
    expect(getFinisherForPiece('r').kind).toBe('stomp');
    expect(getFinisherForPiece('q').kind).toBe('strike');
    expect(getFinisherForPiece('n').kind).toBe('leap');
    expect(getFinisherForPiece('b').kind).toBe('beam');
    expect(getFinisherForPiece('p').kind).toBe('uppercut');
    expect(getFinisherForPiece('k').kind).toBe('strike');
  });
});
