import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type {
  AccountProfile,
  ActionAck,
  ConnectionQuality,
  MatchOptions,
  QueueStatus,
  RoomMove,
  RoomState,
  Seat,
} from '@arcade-chess/shared';
import { ensureGuestSession } from '../lib/accountClient';

const SESSION_KEY = 'arcade-chess:room-session:v1';

interface SavedSession {
  code: string;
  token: string;
}

function loadSavedSession(): SavedSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (typeof parsed.code === 'string' && typeof parsed.token === 'string') {
      return { code: parsed.code, token: parsed.token };
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(session: SavedSession | null): void {
  try {
    if (!session) window.sessionStorage.removeItem(SESSION_KEY);
    else window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore sessionStorage errors
  }
}

function qualityFromPing(pingMs: number | null, offline: boolean): ConnectionQuality {
  if (offline) return 'offline';
  if (pingMs === null || pingMs < 100) return 'good';
  if (pingMs <= 250) return 'fair';
  return 'poor';
}

export function useFriendRoom(
  champion = 4,
  onAccountEnsure?: (account: AccountProfile) => void,
) {
  const generation = useRef(0);
  const current = useRef<Socket | null>(null);
  const resumeRef = useRef<SavedSession | null>(null);
  const lastSeqRef = useRef(0);
  const pendingMoveRef = useRef<{ move: RoomMove; matchId: number } | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const pingMsRef = useRef<number | null>(null);

  const [room, setRoom] = useState<RoomState | null>(null);
  const [seat, setSeat] = useState<Seat>(0);
  const [spectator, setSpectator] = useState(false);
  const [queueStatus, setQueueStatus] = useState<QueueStatus | null>(null);
  const [ratedInvite, setRatedInvite] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [reaction, setReaction] = useState<{ index: number } | null>(null);

  const stopPing = useCallback(() => {
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const leave = useCallback(() => {
    generation.current++;
    stopPing();
    current.current?.removeAllListeners().disconnect();
    current.current = null;
    resumeRef.current = null;
    pendingMoveRef.current = null;
    lastSeqRef.current = 0;
    pingMsRef.current = null;
    saveSession(null);
    setRoom(null);
    setSpectator(false);
    setQueueStatus(null);
    setRatedInvite(null);
    setConnecting(false);
    setOffline(false);
    setPingMs(null);
    setClockOffsetMs(0);
    setReaction(null);
    setProblem('');
  }, [stopPing]);

  useEffect(
    () => () => {
      stopPing();
      current.current?.removeAllListeners().disconnect();
    },
    [stopPing],
  );

  const attachSocket = useCallback(
    async (onReady: (socket: Socket) => void) => {
      const id = generation.current;
      const client = await import('socket.io-client').catch(() => null);
      if (generation.current !== id) return;
      if (!client) {
        setConnecting(false);
        setProblem('Unable to load friend rooms. Check your connection and try again.');
        return;
      }

      const socket = client.io({
        path: '/duel',
        withCredentials: true,
        transports: ['websocket', 'polling'],
        timeout: 6000,
        forceNew: true,
        reconnection: true,
        reconnectionAttempts: 12,
        reconnectionDelay: 500,
        reconnectionDelayMax: 4000,
        randomizationFactor: 0.4,
      });
      current.current = socket;

      let joined = false;
      const fail = (message: string) => {
        leave();
        setProblem(message);
      };

      const startPing = () => {
        stopPing();
        const runPing = () => {
          if (!socket.connected) return;
          const sentAt = Date.now();
          socket.emit(
            'pingCheck',
            sentAt,
            (reply?: { clientTs: number; serverTs: number }) => {
              if (!reply) return;
              const rtt = Math.max(0, Date.now() - reply.clientTs);
              pingMsRef.current = rtt;
              setPingMs(rtt);
              setClockOffsetMs(reply.serverTs + rtt / 2 - Date.now());
            },
          );
        };
        runPing();
        pingTimerRef.current = window.setInterval(runPing, 5000);
      };

      const flushPendingMove = () => {
        const pending = pendingMoveRef.current;
        if (!pending || !socket.connected) return;
        pendingMoveRef.current = null;
        socket.emit('action', 'move', pending.move, pending.matchId, (_ack?: ActionAck) => {});
      };

      socket.on('connect', () => {
        setOffline(false);
        startPing();
        if (!joined) {
          onReady(socket);
        } else if (!socket.recovered) {
          const saved = resumeRef.current;
          if (saved) {
            socket.emit('resume', saved.code, saved.token, (ack?: ActionAck) => {
              if (ack?.ok) flushPendingMove();
            });
          } else {
            fail('Your connection expired. Create a new room to play again.');
          }
        } else {
          flushPendingMove();
        }
      });

      socket.on('connect_error', () => {
        if (!joined) fail('Can’t connect to the room server. Please try again.');
        else setOffline(true);
      });

      socket.on('disconnect', () => {
        stopPing();
        setOffline(true);
      });

      socket.on('seat', setSeat);
      socket.on('spectator', setSpectator);
      socket.on('room:rated', (code: string) => {
        setConnecting(false);
        setRatedInvite(code);
      });
      socket.on('queue:status', (status: QueueStatus) => {
        setConnecting(false);
        setQueueStatus(status.queued ? status : null);
      });
      socket.on('resumeToken', (payload: SavedSession) => {
        resumeRef.current = payload;
        saveSession(payload);
      });
      socket.on('problem', fail);
      socket.on('state', (state: RoomState) => {
        // Ignore stale out-of-order state packets
        if (typeof state.seq === 'number' && state.seq < lastSeqRef.current) return;
        if (typeof state.seq === 'number') lastSeqRef.current = state.seq;
        joined = true;
        setConnecting(false);
        setOffline(false);
        if (state.names.length >= 2) setQueueStatus(null);
        setRoom(state);
      });
      socket.on('emote', (index: number) => setReaction({ index }));
    },
    [leave, stopPing],
  );

  // Auto-resume an active seated session after a hard tab reload
  useEffect(() => {
    const saved = loadSavedSession();
    if (!saved) return;
    resumeRef.current = saved;
    setConnecting(true);
    void attachSocket((socket) => {
      socket.emit('resume', saved.code, saved.token, (ack?: ActionAck) => {
        if (!ack?.ok) {
          saveSession(null);
          resumeRef.current = null;
          setConnecting(false);
        }
      });
    });
  }, [attachSocket]);

  async function enter(name: string, options: MatchOptions, code: string | null) {
    leave();
    setConnecting(true);
    // Ensure a verified HttpOnly guest or registered session cookie exists before Socket.io handshake.
    const ensured = await ensureGuestSession(name, champion);
    if (ensured) onAccountEnsure?.(ensured);
    await attachSocket((socket) => {
      socket.emit('enter', name, options, code, champion);
    });
  }

  async function joinQueue(name: string, options: MatchOptions) {
    leave();
    setConnecting(true);
    const ensured = await ensureGuestSession(name, champion);
    if (ensured) onAccountEnsure?.(ensured);
    await attachSocket((socket) => {
      socket.emit('queue:join', name, options, champion);
    });
  }

  function cancelQueue() {
    current.current?.emit('queue:leave');
    leave();
  }

  async function forfeitSeries() {
    const socket = current.current;
    if (!socket?.connected || !room || spectator) return;
    // Wait for the server to commit Elo before refreshing the departing player's profile.
    // If delivery fails, the server still handles disconnects and expired reconnects.
    await socket.timeout(3000).emitWithAck('action', 'forfeit', null, room.matchId).catch(() => {});
  }

  function send(
    action: 'move' | 'offer-draw' | 'accept-draw' | 'withdraw-draw' | 'resign' | 'decline' | 'next' | 'emote',
    payload?: RoomMove | number,
  ) {
    if (spectator || !room) return;
    const enrichedPayload =
      action === 'move' && payload && typeof payload === 'object'
        ? {
            ...payload,
            expectedPly: room.moves.length,
            clientLagMs: pingMsRef.current !== null ? Math.round(pingMsRef.current / 2) : 0,
          }
        : payload;

    if (!current.current?.connected) {
      // Queue at most 1 move during a brief signal blip so it flushes right after resume
      if (action === 'move' && enrichedPayload && typeof enrichedPayload === 'object') {
        pendingMoveRef.current = { move: enrichedPayload, matchId: room.matchId };
      }
      return;
    }

    current.current.emit(
      'action',
      action,
      enrichedPayload,
      room.matchId,
      (ack?: ActionAck) => {
        if (ack && !ack.ok && ack.reason === 'rate-limited') {
          setProblem('Slow down — too many actions sent at once.');
        }
      },
    );
  }

  const quality = qualityFromPing(pingMs, offline);

  return {
    room,
    seat,
    spectator,
    queueStatus,
    ratedInvite,
    problem,
    connecting,
    offline,
    pingMs,
    quality,
    clockOffsetMs,
    reaction,
    enter,
    joinQueue,
    cancelQueue,
    forfeitSeries,
    leave,
    send,
  };
}

export type FriendRoom = ReturnType<typeof useFriendRoom>;
