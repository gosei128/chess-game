import { MIN_RATING, type RoomState } from './types.js';

export const MIN_RATED_PLIES = 4;

export function isOpenRatedSingle(room: RoomState): boolean {
  return room.rated === true && !room.options.series && room.names.length === 2 &&
    !room.result && room.moves.length >= MIN_RATED_PLIES;
}

export function isOpenRatedSeries(room: RoomState): boolean {
  return room.rated === true && room.options.series && room.names.length === 2 && !room.wins.includes(2);
}

export const PROVISIONAL_GAMES_THRESHOLD = 15;

export const PVP_TIERS = [
  { min: MIN_RATING, title: 'BRONZE III' },
  { min: 300, title: 'BRONZE II' },
  { min: 400, title: 'BRONZE I' },
  { min: 500, title: 'SILVER III' },
  { min: 600, title: 'SILVER II' },
  { min: 700, title: 'SILVER I' },
  { min: 800, title: 'GOLD III' },
  { min: 900, title: 'GOLD II' },
  { min: 1000, title: 'GOLD I' },
  { min: 1100, title: 'PLATINUM III' },
  { min: 1200, title: 'PLATINUM II' },
  { min: 1300, title: 'PLATINUM I' },
  { min: 1400, title: 'DIAMOND III' },
  { min: 1500, title: 'DIAMOND II' },
  { min: 1600, title: 'DIAMOND I' },
  { min: 1700, title: 'MASTER III' },
  { min: 1800, title: 'MASTER II' },
  { min: 1900, title: 'MASTER I' },
  { min: 2000, title: 'GRANDMASTER' },
] as const;

export function ratingToTier(rating: number): string {
  for (let i = PVP_TIERS.length - 1; i > 0; i--) {
    if (rating >= PVP_TIERS[i].min) return PVP_TIERS[i].title;
  }
  return PVP_TIERS[0].title;
}

export function nextRatingTier(rating: number) {
  return PVP_TIERS.find((tier) => tier.min > rating);
}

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
