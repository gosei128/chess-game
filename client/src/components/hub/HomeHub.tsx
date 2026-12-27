import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronRight,
  Copy,
  Link,
  Swords,
  Users,
} from 'lucide-react';
import type { GameMode, MatchOptions } from '@arcade-chess/shared';
import type { FriendRoom } from '../../hooks/useFriendRoom';
import { Nickname } from '../hud/NavOverlays';
import type { PreferencesProps } from '../hud/TopNavBar';

export const defaults: MatchOptions = {
  mode: 'bot',
  series: true,
  seconds: 300,
  difficulty: 'Medium',
};
interface Props extends PreferencesProps {
  initialCode: string;
  friend: FriendRoom;
  onLaunch: (options: MatchOptions) => void;
  level: number;
  rank: string;
}

export function HomeHub({ initialCode, friend, onLaunch, level, rank, ...props }: Props) {
  const [step, setStep] = useState<GameMode | 'menu' | 'join'>(initialCode ? 'join' : 'menu');
  const [options, setOptions] = useState(defaults);
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState('');
  const room = friend.room;
  const menu = step === 'menu',
    online = step === 'friend' || step === 'join';
  const name = props.preferences.nickname.trim() || 'Sam';
  function back() {
    friend.leave();
    setCopied('');
    setStep(room || step === 'join' ? 'friend' : 'menu');
    if (initialCode) history.replaceState(null, '', location.pathname);
  }
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      window.prompt('Copy this invitation', value);
    }
  }
  const title = menu
    ? 'Ready to duel?'
    : online
      ? 'Friend room'
      : step === 'bot'
        ? 'Play a bot'
        : 'Pass and play';
  return (
    <main className="hub">
      <div className="welcome">
        <div className="cast">
          <img src={'/assets/emote-' + (online ? 5 : 1) + '.png'} alt="" />
          <img src={'/assets/emote-' + (step === 'solo' ? 4 : 2) + '.png'} alt="" />
          <i />
          <i />
          <i />
        </div>
        <h1>{title}</h1>
        <p>{online ? 'Share the code to play together.' : 'Level ' + level + ' · ' + rank}</p>
      </div>
      <div className="setup" key={room ? 'waiting' : step}>
        {!room && <Nickname {...props} />}
        {menu ? (
          <>
            {(
              [
                ['bot', Bot, 'Play a bot', 'Choose your difficulty'],
                ['friend', Users, 'Play a friend', 'Create or join a room'],
                ['solo', Swords, 'Pass and play', 'Two players, one board'],
              ] as const
            ).map(([mode, Icon, label, hint]) => (
              <button
                className={'mode ' + (mode === 'bot' ? 'primary' : 'soft')}
                key={mode}
                onClick={() => {
                  setStep(mode);
                  setOptions({ ...defaults, mode, seconds: mode === 'solo' ? 0 : 300 });
                }}
              >
                <Icon />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </>
        ) : room ? (
          <>
            <p>Room code</p>
            <button
              className="room-code"
              onClick={() => copy(room.code, 'Code')}
              aria-label={'Copy room code ' + room.code}
            >
              {room.code}
              {copied === 'Code' ? <Check /> : <Copy />}
            </button>
            <p role="status">{friend.offline ? 'Reconnecting…' : 'Waiting for your friend…'}</p>
            <button
              className="primary"
              onClick={() =>
                copy(location.origin + location.pathname + '?room=' + room.code, 'Link')
              }
            >
              <Link />
              {copied === 'Link' ? 'Link copied' : 'Copy invite link'}
            </button>
          </>
        ) : step === 'join' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              friend.enter(name, options, code);
            }}
          >
            <label>
              Room code
              <input
                autoComplete="off"
                placeholder="6 letters or digits"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
            </label>
            <button className="primary" disabled={code.length !== 6 || friend.connecting}>
              {friend.connecting ? 'Joining…' : 'Join room'}
            </button>
          </form>
        ) : (
          <>
            {step === 'bot' && (
              <label>
                Difficulty
                <select
                  value={options.difficulty}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      difficulty: e.target.value as MatchOptions['difficulty'],
                    })
                  }
                >
                  <option>Easy</option>
                  <option>Medium</option>
                  <option>Hard</option>
                </select>
              </label>
            )}
            {step === 'solo' && (
              <label className="auto">
                <input
                  type="checkbox"
                  checked={props.preferences.autoFlipSolo}
                  onChange={(e) => props.onUpdatePreferences({ autoFlipSolo: e.target.checked })}
                />
                Flip after each move
              </label>
            )}
            <label>
              Format
              <select
                value={options.series ? 'series' : 'single'}
                onChange={(e) => setOptions({ ...options, series: e.target.value === 'series' })}
              >
                <option value="series">Best of 3</option>
                <option value="single">Single game</option>
              </select>
            </label>
            <label>
              Time per side
              <select
                value={options.seconds}
                onChange={(e) =>
                  setOptions({
                    ...options,
                    seconds: Number(e.target.value) as MatchOptions['seconds'],
                  })
                }
              >
                <option value={300}>5 minutes</option>
                <option value={180}>3 minutes</option>
                <option value={0}>Untimed</option>
              </select>
            </label>
            <button
              className="primary"
              disabled={friend.connecting}
              onClick={() => (online ? friend.enter(name, options, null) : onLaunch(options))}
            >
              {online ? (
                <>
                  <Users />
                  {friend.connecting ? 'Creating…' : 'Create room'}
                </>
              ) : (
                <>
                  Start game
                  <ArrowRight />
                </>
              )}
            </button>
            {online && (
              <button
                className="soft"
                onClick={() => {
                  friend.leave();
                  setStep('join');
                }}
              >
                Join with a code
              </button>
            )}
          </>
        )}
        {friend.problem && (
          <p className="error" role="alert">
            {friend.problem}
          </p>
        )}
        {!menu && (
          <button onClick={back}>
            <ArrowLeft />
            {room ? 'Cancel room' : 'Back'}
          </button>
        )}
      </div>
    </main>
  );
}
