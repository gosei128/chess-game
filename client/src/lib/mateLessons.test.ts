import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { MATE_GROUPS, MATE_LESSONS } from './mateLessons';

describe('Checkmate Handbook', () => {
  it('has a lesson for each filter and unique reward IDs', () => {
    expect(new Set(MATE_LESSONS.map((lesson) => lesson.id)).size).toBe(MATE_LESSONS.length);
    for (const group of MATE_GROUPS) {
      expect(MATE_LESSONS.some((lesson) => lesson.group === group)).toBe(true);
    }
  });

  for (const lesson of MATE_LESSONS) {
    if (lesson.group === 'Mate in 3') {
      it(`${lesson.name} has no forced mate in two`, () => {
        const board = new Chess(lesson.fen);
        for (const first of board.moves()) {
          board.move(first);
          const replies = board.moves();
          const canEscape = replies.some((reply) => {
            board.move(reply);
            const hasMate = board.moves().some((move) => move.endsWith('#'));
            board.undo();
            return !hasMate;
          });
          expect(board.isStalemate() || canEscape, first).toBe(true);
          board.undo();
        }
      });
    }

    it(`${lesson.name} ends with the player delivering checkmate`, () => {
      const board = new Chess(lesson.fen);
      const forced = lesson.group !== 'Traps';
      if (forced) {
        expect(board.turn()).toBe(lesson.side);
        expect(lesson.group).toBe(`Mate in ${(lesson.steps.length + 1) / 2}`);
      } else {
        expect(board.fen()).toBe(new Chess().fen());
      }
      for (const [index, step] of lesson.steps.entries()) {
        expect(board.isGameOver()).toBe(false);
        if (forced && board.turn() !== lesson.side) {
          expect(board.moves()).toHaveLength(1);
        }
        if (forced && index < lesson.steps.length - 1) {
          expect(board.moves().some((move) => move.endsWith('#'))).toBe(false);
        }
        expect(board.move(step.uci).lan).toBe(step.uci);
      }
      expect(board.isCheckmate()).toBe(true);
      expect(board.turn()).not.toBe(lesson.side);
    });
  }
});
