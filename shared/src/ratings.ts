import { MIN_RATING } from './types.js';

export const PROVISIONAL_GAMES_THRESHOLD = 15;

export function kFactorFor(rating: number, gamesPlayed: number): number {
  if (gamesPlayed < PROVISIONAL_GAMES_THRESHOLD) return 40;
  if (rating >= 2000) return 16;
  return 24;
}

export function computeEloDelta(
  ratingA: number,
  ratingB: number,
  scoreA: 0 | 0.5 | 1,
  gamesA = PROVISIONAL_GAMES_THRESHOLD,
  gamesB = PROVISIONAL_GAMES_THRESHOLD,
): { deltaA: number; deltaB: number } {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const expectedB = 1 - expectedA;
  const kA = kFactorFor(ratingA, gamesA);
  const kB = kFactorFor(ratingB, gamesB);
  const deltaA = Math.round(kA * (scoreA - expectedA));
  const deltaB = Math.round(kB * (1 - scoreA - expectedB));
  return { deltaA, deltaB };
}

export function previewElo(player: number, rival: number, gamesPlayed: number) {
  const win = computeEloDelta(player, rival, 1, gamesPlayed).deltaA;
  const loss = computeEloDelta(player, rival, 0, gamesPlayed).deltaA;
  return { win, loss: Math.max(MIN_RATING - player, loss) };
}
