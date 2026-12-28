import type { PieceColor } from '@arcade-chess/shared';

export function seriesReward(
  series: boolean,
  winner: PieceColor | 'draw' | undefined,
  player: PieceColor,
  score: [number, number],
) {
  if (!series || !winner || winner === 'draw') return null;
  const seat = winner === player ? 0 : 1;
  const slot = score[seat];
  if (slot !== 1 && slot !== 2) return null;
  // Local and server scores already include the win. Only delay its presentation.
  const before: [number, number] = [...score];
  before[seat]--;
  return { side: seat === 0 ? 'player' : 'rival', slot, before } as const;
}
