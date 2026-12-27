import { useCallback, useEffect, useRef, useState } from 'react';
import type { FxEvent, PieceColor, UserPreferences } from '@arcade-chess/shared';
import { useChessGame } from '../../hooks/useChessGame';
import { ARCADE_EMOTES, type ArcadeProfile, type EmoteDef } from '../../lib/arcadeState';
import { chooseBotMove } from '../../lib/botEngine';
import { fxBus } from '../../lib/fxBus';
import { soundEngine } from '../../lib/sfx';
import { ChessBoard, type BoardPopupFx } from '../board/ChessBoard';
import { ArcadeRightRail, type LiveQuestStatus } from '../hud/ArcadeRightRail';
import { BestOfThreeBanner } from '../hud/BestOfThreeBanner';

import { GameOverModal } from '../hud/GameOverModal';
import { Dialog } from '../hud/NavOverlays';
import { PlayerCard } from '../hud/PlayerCard';

import type { MatchOptions, Seat } from '@arcade-chess/shared';
import type { FriendRoom } from '../../hooks/useFriendRoom';
import { MoveHistory } from '../hud/MoveHistory';
import { BookOpen, Box, Flag, Handshake, RotateCw, Smile, Swords } from 'lucide-react';

interface SoloArenaProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  profile: ArcadeProfile;
  options: MatchOptions;
  friend: FriendRoom;
  round: number;
  wins: [number, number];
  muted: boolean;
  toggleMute: () => void;
  paused: boolean;
  setQuests: React.Dispatch<React.SetStateAction<LiveQuestStatus>>;
  onPlaying: (playing: boolean) => void;
  onAward: (xp: number, won: boolean, draw: boolean) => void;
  onContinue: (score: [number, number], complete: boolean) => void;
  onHome: () => void;
}

const EMOTE_COOLDOWN_MS = 2500;
type Panel = 'Draw' | 'Resign' | 'Moves' | 'Emotes' | 'Game' | 'Result' | null;
export function SoloArena({
  preferences,
  onUpdatePreferences,
  profile,
  options,
  friend,
  round,
  wins,
  muted: emotesMuted,
  toggleMute,
  paused,
  setQuests,
  onPlaying,
  onAward,
  onContinue,
  onHome,
}: SoloArenaProps) {
  const { room, seat, offline } = friend;
  const shared = options.mode === 'solo';
  const player: PieceColor = round % 2 !== (room ? seat : 0) ? 'w' : 'b';
  const rival: PieceColor = player === 'w' ? 'b' : 'w';
  const other: Seat = seat ? 0 : 1;
  const name = room?.names[seat] || preferences.nickname.trim() || 'Sam';
  const opponent = room?.names[other] || (shared ? 'Player 2' : 'Giga Knight');
  const rivalName = opponent === name ? opponent + ' (rival)' : opponent;
  const {
    state,
    selectSquare,
    attemptMove,
    commitMove,
    confirmPromotion,
    cancelPromotion,
    clearSelection,
    resign,
    agreeDraw,
    flagTimeout,
  } = useChessGame(room ? (move) => friend.send('move', move) : undefined);
  const [panel, setPanel] = useState<Panel>(null);
  const [manual, setManual] = useState(player);
  const [pov3d, setPov3d] = useState(true);
  const orientation = shared && preferences.autoFlipSolo ? state.turn : manual;
  const [pendingXp, setPendingXp] = useState(0);
  const [clock, setClock] = useState([options.seconds * 1000, options.seconds * 1000]);
  const ended = useRef(false);
  const waiting = !!room && (offline || room.away !== null);
  const result = room
    ? state.moves.length === room.moves.length
      ? room.result
      : null
    : state.result;
  const score: [number, number] = room
    ? [room.wins[seat], room.wins[other]]
    : [wins[0] + Number(result?.winner === player), wins[1] + Number(result?.winner === rival)];
  const complete = !options.series || score.includes(2);

  // Apply accepted moves in order, including any missed during reconnection.
  const played = useRef(0);
  useEffect(() => {
    if (!room) return;
    while (played.current < room.moves.length) {
      const m = room.moves[played.current++];
      commitMove(m.from, m.to, m.promotion);
    }
    setClock(room.clocks);
  }, [room, commitMove]);

  useEffect(() => {
    if (result) {
      if (ended.current) return;
      ended.current = true;
      const win = result.winner === player,
        draw = result.winner === 'draw';
      const earned = pendingXp + (win ? 80 : draw ? 40 : 25);
      setPendingXp(earned);
      onAward(earned, win, draw);
      setPanel('Result');
    } else if (state.moves.length) onPlaying(true);
  }, [result, pendingXp, state.moves.length, onAward, onPlaying, player]);

  useEffect(() => {
    if (options.mode !== 'bot' || state.turn !== rival || result || paused) return;
    const id = setTimeout(() => {
      const m = chooseBotMove(state.fen, options.difficulty);
      if (m) attemptMove(m.from, m.to, m.promotion);
    }, 550);
    return () => clearTimeout(id);
  }, [options, state.turn, state.fen, result, rival, attemptMove, paused]);

  useEffect(() => {
    if (!options.seconds || !state.moves.length || paused || waiting || result) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      const elapsed = now - last;
      last = now;
      const active = state.turn === 'w' ? 0 : 1;
      setClock((c) => c.map((v, i) => (i === active ? Math.max(0, v - elapsed) : v)));
    }, 200);
    return () => clearInterval(id);
  }, [options.seconds, state.turn, state.moves.length, paused, waiting, result]);
  useEffect(() => {
    if (!room && options.seconds && !result && clock.includes(0))
      flagTimeout(clock[0] === 0 ? 'w' : 'b');
  }, [clock, result, room, options.seconds, flagTimeout]);

  // FX & Emotes state
  const [activePopup, setActivePopup] = useState<BoardPopupFx | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [activeEmote, setActiveEmote] = useState<{
    emote: EmoteDef;
    sender: 'player' | 'opponent';
    key: number;
  } | null>(null);
  const [emoteCooldown, setEmoteCooldown] = useState(false);

  const popupTimerRef = useRef<number | null>(null);
  const emoteTimerRef = useRef<number | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(preferences.soundEnabled);
  const emotesMutedRef = useRef(emotesMuted);
  const moveCountRef = useRef(state.moves.length);

  soundEnabledRef.current = preferences.soundEnabled;
  emotesMutedRef.current = emotesMuted;
  moveCountRef.current = state.moves.length;

  const triggerEmoteBubble = useCallback(
    (emote: EmoteDef, sender: 'player' | 'opponent', enforceCooldown: boolean) => {
      if (sender === 'opponent' && emotesMutedRef.current) return;
      if (enforceCooldown && emoteCooldown) return;

      const hotkeyIdx = Math.max(0, emote.hotkey - 1);
      if (sender === 'player' || !emotesMutedRef.current) {
        soundEngine.playEmote(soundEnabledRef.current, hotkeyIdx);
      }

      setActiveEmote({ emote, sender, key: Date.now() });
      if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
      emoteTimerRef.current = window.setTimeout(() => {
        setActiveEmote(null);
      }, 2800);

      if (enforceCooldown) {
        setEmoteCooldown(true);
        if (cooldownTimerRef.current) window.clearTimeout(cooldownTimerRef.current);
        cooldownTimerRef.current = window.setTimeout(() => {
          setEmoteCooldown(false);
        }, EMOTE_COOLDOWN_MS);
      }
    },
    [emoteCooldown],
  );

  // Subscribe to decoupled fxBus for captures, checks, castles, forks, and SFX
  useEffect(() => {
    const showPopup = (popup: Omit<BoardPopupFx, 'id'>) => {
      setActivePopup({ ...popup, id: Date.now() + Math.random() });
      if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
      popupTimerRef.current = window.setTimeout(() => {
        setActivePopup(null);
      }, 1350);
    };

    return fxBus.subscribe((event: FxEvent) => {
      switch (event.type) {
        case 'move':
          soundEngine.playMove(soundEnabledRef.current);
          if (event.color === player) setPendingXp((xp) => xp + 5);
          break;
        case 'capture':
          soundEngine.playCapture(soundEnabledRef.current);
          setShakeKey((k) => k + 1);
          if (event.color === player) {
            setPendingXp((xp) => xp + 10);
            showPopup({
              square: event.to,
              label: '+10 XP',
              variant: 'xp',
              isCapture: true,
            });
          } else {
            showPopup({
              square: event.to,
              label: 'Capture!',
              variant: 'check',
              isCapture: true,
            });
          }
          break;
        case 'castle':
          soundEngine.playVictory(soundEnabledRef.current);
          if (event.color === player) {
            const moveNum = Math.floor(moveCountRef.current / 2) + 1;
            const completedEarly = moveNum <= 10;
            setPendingXp((xp) => xp + (completedEarly ? 75 : 25));
            if (completedEarly) {
              setQuests((q) => ({ ...q, castleBeforeTen: true }));
            }
            showPopup({
              square: event.kingTo,
              label: 'Castle!',
              variant: 'tactic',
            });
          }
          break;
        case 'fork':
          if (event.color === player) {
            setPendingXp((xp) => xp + 100);
            setQuests((q) => ({ ...q, knightForkExecuted: true }));
            showPopup({
              square: event.square,
              label: 'Fork! +100 XP',
              variant: 'tactic',
            });
          }
          break;
        case 'enPassant':
          if (event.color === player) setPendingXp((xp) => xp + 25);
          showPopup({
            square: event.to,
            label: 'En passant!',
            variant: 'tactic',
            isCapture: true,
          });
          break;
        case 'promotion':
          soundEngine.playVictory(soundEnabledRef.current);
          if (event.color === player) setPendingXp((xp) => xp + 30);
          showPopup({
            square: event.square,
            label: 'Promotion!',
            variant: 'xp',
          });
          break;
        case 'check':
          soundEngine.playCheck(soundEnabledRef.current);
          showPopup({
            square: event.kingSquare,
            label: 'Check!',
            variant: 'check',
          });
          break;
        case 'checkmate':
          soundEngine.playVictory(soundEnabledRef.current);
          break;
        default:
          break;
      }
    });
  }, [player, setQuests]);

  // Reactive opponent emotes in Vs. Bot mode on dramatic captures or checks
  useEffect(() => {
    if (options.mode !== 'bot' || state.moves.length === 0) return;
    const latest = state.moves[state.moves.length - 1];
    if (!latest) return;

    if (latest.color === player && (latest.captured || latest.isCheck)) {
      const reaction = latest.isCheck
        ? ARCADE_EMOTES[1] // Shocked King
        : Math.random() < 0.65
          ? ARCADE_EMOTES[1]
          : ARCADE_EMOTES[2]; // Angry Rook
      const timer = window.setTimeout(() => {
        triggerEmoteBubble(reaction, 'opponent', false);
      }, 240);
      return () => window.clearTimeout(timer);
    }
  }, [state.moves, options.mode, triggerEmoteBubble]);

  const send = useCallback(
    (e: EmoteDef) => {
      if (emoteCooldown || waiting || result) return;
      triggerEmoteBubble(e, 'player', true);
      if (room) friend.send('emote', e.hotkey - 1);
      setPanel(null);
    },
    [emoteCooldown, waiting, result, triggerEmoteBubble, room, friend],
  );
  const received = useRef(friend.reaction);
  useEffect(() => {
    if (friend.reaction && received.current !== friend.reaction) {
      received.current = friend.reaction;
      triggerEmoteBubble(ARCADE_EMOTES[friend.reaction.index], 'opponent', false);
    }
  }, [friend.reaction, triggerEmoteBubble]);
  useEffect(() => {
    if (paused || panel || state.pendingPromotion) return;
    const key = (e: KeyboardEvent) => {
      const emote = ARCADE_EMOTES[Number(e.key) - 1];
      if (emote && !e.ctrlKey && !e.altKey && !e.metaKey) send(emote);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [send, paused, panel, state.pendingPromotion]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
      if (emoteTimerRef.current) window.clearTimeout(emoteTimerRef.current);
      if (cooldownTimerRef.current) window.clearTimeout(cooldownTimerRef.current);
    };
  }, []);

  function flip() {
    if (shared && preferences.autoFlipSolo) onUpdatePreferences({ autoFlipSolo: false });
    setManual(orientation === 'w' ? 'b' : 'w');
    setPanel(null);
  }
  function person(color: PieceColor) {
    const isRival = color === rival;
    const { capturedByWhite, capturedByBlack, materialDiff } = state.capturedSummary;
    const white = color === 'w';
    const champion =
      room?.champions[isRival ? other : seat] ??
      (isRival ? (preferences.champion === 1 ? 2 : 1) : (preferences.champion ?? 4));
    return (
      <PlayerCard
        champion={champion}
        name={isRival ? rivalName : name}
        rival={isRival}
        color={color}
        shared={shared}
        active={!result && state.turn === color}
        check={!result && state.turn === color && state.inCheck}
        captured={white ? capturedByWhite : capturedByBlack}
        advantage={white ? materialDiff : -materialDiff}
        pieceSet={preferences.pieceSet}
        wins={options.series ? score[isRival ? 1 : 0] : 0}
        clock={options.seconds ? Math.ceil(clock[white ? 0 : 1] / 1000) : null}
        reaction={
          activeEmote?.sender === (isRival ? 'opponent' : 'player') ? activeEmote.emote : undefined
        }
        reactionKey={
          activeEmote?.sender === (isRival ? 'opponent' : 'player') ? activeEmote.key : undefined
        }
      />
    );
  }
  const tray = (
    <ArcadeRightRail
      muted={emotesMuted}
      toggle={toggleMute}
      send={send}
      cooling={emoteCooldown || !!result || waiting}
    />
  );
  const moves = <MoveHistory moves={state.moves} pieceSet={preferences.pieceSet} />;
  const actions = result ? (
    <button className="result-link" onClick={() => setPanel('Result')}>
      Show result
    </button>
  ) : (
    <>
      <button disabled={waiting} onClick={() => setPanel('Draw')}>
        <Handshake />
        {room?.drawOffer === seat ? 'Draw offered' : 'Draw'}
      </button>
      <button disabled={waiting} className="resign" onClick={() => setPanel('Resign')}>
        <Flag />
        Resign
      </button>
    </>
  );
  function confirm() {
    if (room) friend.send(panel === 'Draw' ? 'draw' : 'resign');
    else if (panel === 'Draw') agreeDraw();
    else resign(shared ? state.turn : player);
    setPanel(null);
  }
  return (
    <main className="arena">
      <div className="flank left">
        {person(rival)}
        <section className="rail">
          <button className="rail-title" onClick={() => setPanel('Moves')}>
            Moves
            <BookOpen />
          </button>
          {moves}
        </section>
      </div>
      <div className="stage">
        <BestOfThreeBanner
          series={options.series}
          rival={score[1]}
          player={score[0]}
          round={round}
          callout={waiting ? 'Reconnecting…' : result ? undefined : activePopup?.label}
        />
        <div className="compact">{person(orientation === 'w' ? 'b' : 'w')}</div>
        <ChessBoard
          boardPieces={state.boardPieces}
          turn={state.turn}
          orientation={orientation}
          pieceSet={preferences.pieceSet}
          selectedSquare={state.selectedSquare}
          legalTargets={state.legalTargets}
          lastMove={state.lastMove}
          checkedKingSquare={state.checkedKingSquare}
          pendingPromotion={result ? null : state.pendingPromotion}
          activePopup={activePopup}
          shakeKey={shakeKey}
          pov3d={pov3d}
          reducedFx={preferences.reducedFx}
          disabled={!!result || waiting || paused}
          allowedColors={shared ? ['w', 'b'] : [player]}
          onSelectSquare={selectSquare}
          onAttemptMove={attemptMove}
          onConfirmPromotion={confirmPromotion}
          onCancelPromotion={cancelPromotion}
          onClearSelection={clearSelection}
        />
        <div className="compact">{person(orientation)}</div>
        <div className="match-controls">
          <button className="compact" onClick={() => setPanel('Emotes')}>
            <Smile />
            Emotes
          </button>
          <button className="compact" onClick={() => setPanel('Moves')}>
            <BookOpen />
            Moves
          </button>
          <button onClick={flip}>
            <RotateCw />
            Flip<span>board</span>
          </button>
          <button
            onClick={() => setPov3d((v) => !v)}
            title={pov3d ? 'Switch to flat 2D top-down view' : 'Switch to 3D tabletop POV'}
          >
            <Box />
            {pov3d ? '3D POV' : '2D Flat'}
          </button>
          <button className="compact" onClick={() => setPanel(result ? 'Result' : 'Game')}>
            <Swords />
            {result ? 'Result' : 'Game'}
          </button>
          <div className="desktop-actions">{actions}</div>
        </div>
      </div>
      <div className="flank right">
        {person(player)}
        <section className="rail">{tray}</section>
      </div>
      {panel === 'Result' && result && (
        <GameOverModal
          result={result}
          player={player}
          moves={state.moves}
          profile={profile}
          xp={pendingXp}
          name={name}
          rival={rivalName}
          complete={complete}
          score={options.series ? [score[1], score[0]].join(' – ') : ''}
          ready={room?.ready[seat]}
          requested={room?.ready[other]}
          onContinue={() => onContinue(score, complete)}
          onHome={onHome}
          onView={() => setPanel(null)}
        />
      )}
      {panel && panel !== 'Result' && (
        <Dialog title={panel} onClose={() => setPanel(null)}>
          {panel === 'Game' ? (
            <div className="pair">{actions}</div>
          ) : panel === 'Moves' ? (
            moves
          ) : panel === 'Emotes' ? (
            tray
          ) : (
            <>
              <p>
                {panel === 'Draw'
                  ? room
                    ? room.drawOffer === seat
                      ? 'Withdraw your draw offer?'
                      : 'Offer a draw to your friend?'
                    : 'End this game as a draw?'
                  : shared
                    ? (state.turn === 'w' ? 'White' : 'Black') + ' resigns.'
                    : 'Resigning gives this game to ' + rivalName + '.'}
              </p>
              <button className="primary" onClick={() => setPanel(null)}>
                Keep playing
              </button>
              {panel === 'Draw' && room?.drawOffer === seat ? (
                <button
                  className="soft"
                  onClick={() => {
                    friend.send('decline');
                    setPanel(null);
                  }}
                >
                  Withdraw offer
                </button>
              ) : (
                <button className={panel === 'Resign' ? 'danger' : 'soft'} onClick={confirm}>
                  {panel === 'Draw'
                    ? room
                      ? 'Offer draw'
                      : 'Agree to draw'
                    : 'Confirm resignation'}
                </button>
              )}
            </>
          )}
        </Dialog>
      )}
      {room?.drawOffer === other && !panel && (
        <Dialog title="Draw offered" onClose={() => friend.send('decline')}>
          <p>{rivalName} offered a draw.</p>
          <button className="primary" onClick={() => friend.send('draw')}>
            Accept draw
          </button>
          <button className="soft" onClick={() => friend.send('decline')}>
            Decline
          </button>
        </Dialog>
      )}
    </main>
  );
}
