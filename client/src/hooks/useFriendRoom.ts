import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { MatchOptions, RoomMove, RoomState, Seat } from '@arcade-chess/shared';

export function useFriendRoom(champion = 4) {
  const generation = useRef(0);
  const current = useRef<Socket | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [seat, setSeat] = useState<Seat>(0);
  const [problem, setProblem] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [offline, setOffline] = useState(false);
  const [reaction, setReaction] = useState<{ index: number } | null>(null);

  const leave = useCallback(() => {
    generation.current++;
    current.current?.removeAllListeners().disconnect();
    current.current = null;
    setRoom(null);
    setConnecting(false);
    setOffline(false);
    setReaction(null);
    setProblem('');
  }, []);
  useEffect(
    () => () => {
      current.current?.removeAllListeners().disconnect();
    },
    [],
  );

  async function enter(name: string, options: MatchOptions, code: string | null) {
    leave();
    setConnecting(true);
    const id = generation.current;
    const client = await import('socket.io-client').catch(() => null);
    if (generation.current !== id) return;
    if (!client) {
      setConnecting(false);
      setProblem('Unable to load friend rooms. Check your connection and try again.');
      return;
    }
    const socket = client.io({ path: '/duel', timeout: 6000, forceNew: true });
    current.current = socket;
    let joined = false;
    const fail = (message: string) => {
      leave();
      setProblem(message);
    };
    socket.on('connect', () => {
      setOffline(false);
      if (!joined) socket.emit('enter', name, options, code, champion);
      else if (!socket.recovered) fail('Your connection expired. Create a new room to play again.');
    });
    socket.on('connect_error', () => {
      if (!joined) fail('Can’t connect to the room server. Please try again.');
    });
    socket.on('disconnect', () => setOffline(true));
    socket.on('seat', setSeat);
    socket.on('problem', fail);
    socket.on('state', (state: RoomState) => {
      joined = true;
      setConnecting(false);
      setRoom(state);
    });
    socket.on('emote', (index: number) => setReaction({ index }));
  }
  function send(
    action: 'move' | 'draw' | 'resign' | 'decline' | 'next' | 'emote',
    payload?: RoomMove | number,
  ) {
    if (current.current?.connected && room)
      current.current.emit('action', action, payload, room.matchId);
  }
  return { room, seat, problem, connecting, offline, reaction, enter, leave, send };
}

export type FriendRoom = ReturnType<typeof useFriendRoom>;
