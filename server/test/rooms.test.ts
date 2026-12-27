import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Duel } from '../src/rooms.js';

function createDuel(series = true) {
  return new Duel('ABC123', 'Sam', { mode: 'friend', series, seconds: 180, difficulty: 'Medium' }, 4);
}

test('rejects illegal moves and turns belonging to the other seat', () => {
  const duel = createDuel();
  duel.move(1, { from: 'e2', to: 'e4' });
  duel.move(0, { from: 'e2', to: 'e5' });
  assert.equal(duel.state.moves.length, 0);
  duel.move(0, { from: 'e2', to: 'e4' });
  assert.equal(duel.state.moves.length, 1);
  assert.equal(duel.game.turn(), 'b');
});

test('awards the winning seat a crown, waits for both players and swaps colors', () => {
  const duel = createDuel();
  duel.move(0, { from: 'f2', to: 'f3' });
  duel.move(1, { from: 'e7', to: 'e5' });
  duel.move(0, { from: 'g2', to: 'g4' });
  duel.move(1, { from: 'd8', to: 'h4' });
  assert.deepEqual(duel.state.result, { winner: 'b', reason: 'checkmate' });
  duel.advance(0);
  assert.equal(duel.state.round, 1);
  duel.advance(1);
  assert.equal(duel.color(1), 'w');
  assert.deepEqual(duel.state.wins, [0, 1]);
  duel.finish({ winner: 'w', reason: 'resignation' });
  assert.deepEqual(duel.state.wins, [0, 2]);
  duel.advance(1);
  duel.advance(0);
  assert.deepEqual(duel.state.wins, [0, 0]);
  assert.equal(duel.state.round, 1);
  assert.equal(duel.state.matchId, 3);
});

test('single-game rematches reset the position even though the round stays at one', () => {
  const duel = createDuel(false);
  duel.move(0, { from: 'd2', to: 'd4' });
  duel.finish({ winner: 'draw', reason: 'draw-agreement' });
  duel.advance(0);
  duel.advance(1);
  assert.equal(duel.state.matchId, 2);
  assert.equal(duel.state.round, 1);
  assert.deepEqual(duel.state.moves, []);
  assert.equal(duel.game.turn(), 'w');
});

test('clock pauses before the opening move and while a player reconnects', () => {
  const duel = createDuel();
  duel.lastTick -= 200000;
  assert.equal(duel.tick(), false);
  duel.move(0, { from: 'e2', to: 'e4' });
  duel.state.away = 1;
  duel.lastTick -= 200000;
  assert.equal(duel.tick(), false);
  duel.state.away = null;
  duel.lastTick -= 200000;
  assert.equal(duel.tick(), true);
  assert.deepEqual(duel.state.result, { winner: 'w', reason: 'timeout' });
  assert.equal(duel.tick(), false);
  assert.deepEqual(duel.state.wins, [1, 0]);
});
