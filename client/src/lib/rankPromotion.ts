import { ratingToTier, type RoomState, type Seat } from '@arcade-chess/shared';

type RatingResult = Pick<RoomState, 'code' | 'matchId' | 'rated' | 'ratings' | 'ratingDeltas'>;

// The account cache can refresh before or after the room. Derive both
// ratings from the same settled result, including series forfeits.
export function rankPromotion(room: RatingResult | null, seat: Seat, spectator: boolean, complete: boolean) {
  if (!room?.rated || spectator || !complete) return null;
  const after = room.ratings?.[seat];
  const delta = room.ratingDeltas?.[seat];
  if (after == null || delta == null || delta <= 0) return null;
  const before = after - delta;
  if (ratingToTier(before) === ratingToTier(after)) return null;
  return { id: `${room.code}:${room.matchId}:${seat}`, before, after };
}
