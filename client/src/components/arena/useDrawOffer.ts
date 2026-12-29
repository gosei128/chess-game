import { useEffect, useState } from 'react';
import type { RoomState, Seat } from '@arcade-chess/shared';

export type DrawPhase = 'incoming' | 'outgoing' | 'accepted' | 'declined';

// Only play a response for a live offer we actually saw. Room snapshots are
// also used for reconnects and can still contain an earlier response.
export function useDrawOffer(room: RoomState | null, seat: Seat, spectator: boolean, offline: boolean) {
  const [seen, setSeen] = useState<number>();
  const [local, setLocal] = useState<DrawPhase>();
  const id = !spectator && !offline && room?.away === null ? room.drawOfferId : undefined;
  useEffect(() => {
    if (id !== undefined) setSeen(id);
    else if (offline || room?.away != null) setSeen(undefined);
  }, [id, offline, room?.away]);

  let phase: DrawPhase | undefined;
  if (!room) phase = local;
  else if (id !== undefined) phase = room.drawOffer === seat ? 'outgoing' : 'incoming';
  else if (seen !== undefined && !spectator && !offline) {
    if (room.result?.reason === 'draw-agreement') phase = 'accepted';
    else if (room.drawDeclined?.offerId === seen) phase = 'declined';
  }
  return {
    phase,
    setLocal,
    finish() {
      setSeen(undefined);
      setLocal(undefined);
    },
  };
}
