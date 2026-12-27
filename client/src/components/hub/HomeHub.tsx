import { useEffect, useState } from 'react';
import {
  Bot,
  Box,
  Check,
  Copy,
  Globe,
  Link,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getPieceAssetPath,
  type AccountProfile,
  type GameMode,
  type MatchOptions,
  type PieceColor,
  type PieceType,
} from '@arcade-chess/shared';
import type { FriendRoom } from '../../hooks/useFriendRoom';
import type { ArcadeProfile } from '../../lib/arcadeState';
import { PIECE_SETS } from '../../lib/preferences';
import { BOT_PROFILES } from '../../lib/botEngine';
import { BlueGemIcon, GoldCoinIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';
import type { ProgressionState } from '../../lib/progression';
import type { PreferencesProps, Section } from '../hud/TopNavBar';

export const defaults: MatchOptions = {
  mode: 'bot',
  series: true,
  escalating: false,
  seconds: 300,
  difficulty: 'Medium',
};

interface Props extends PreferencesProps {
  initialCode: string;
  friend: FriendRoom;
  onLaunch: (options: MatchOptions) => void;
  profile: ArcadeProfile;
  account: AccountProfile | null;
  progression: ProgressionState;
  onOpenSettings: () => void;
  onOpenSection: (section: Section) => void;
}

const PREVIEW_PIECES: Record<string, [PieceColor, PieceType]> = {
  '0,0': ['b', 'r'],
  '0,1': ['b', 'n'],
  '0,2': ['b', 'b'],
  '0,3': ['b', 'q'],
  '0,4': ['b', 'k'],
  '0,5': ['b', 'b'],
  '0,7': ['b', 'r'],
  '1,0': ['b', 'p'],
  '1,1': ['b', 'p'],
  '1,2': ['b', 'p'],
  '1,3': ['b', 'p'],
  '1,5': ['b', 'p'],
  '1,6': ['b', 'p'],
  '1,7': ['b', 'p'],
  '2,5': ['b', 'n'],
  '3,4': ['b', 'p'],
  '4,4': ['w', 'p'],
  '5,5': ['w', 'n'],
  '6,0': ['w', 'p'],
  '6,1': ['w', 'p'],
  '6,2': ['w', 'p'],
  '6,3': ['w', 'p'],
  '6,5': ['w', 'p'],
  '6,6': ['w', 'p'],
  '6,7': ['w', 'p'],
  '7,0': ['w', 'r'],
  '7,1': ['w', 'n'],
  '7,2': ['w', 'b'],
  '7,3': ['w', 'q'],
  '7,4': ['w', 'k'],
  '7,5': ['w', 'b'],
  '7,7': ['w', 'r'],
};

const TIME_OPTIONS: ReadonlyArray<{ seconds: MatchOptions['seconds']; label: string }> = [
  { seconds: 180, label: '3 min' },
  { seconds: 300, label: '5 min' },
  { seconds: 0, label: 'Untimed' },
];

const DIFFICULTIES: ReadonlyArray<{ value: MatchOptions['difficulty']; label: string }> = [
  { value: 'Easy', label: 'Easy' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Hard', label: 'Hard' },
];

export function HomeHub({
  initialCode,
  friend,
  onLaunch,
  profile,
  account,
  progression,
  onOpenSettings,
  onOpenSection,
  preferences,
  onUpdatePreferences,
}: Props) {
  const [options, setOptions] = useState<MatchOptions>(() =>
    initialCode ? { ...defaults, mode: 'friend' } : defaults,
  );
  const [quickMatchTab, setQuickMatchTab] = useState(false);
  const [queueElapsed, setQueueElapsed] = useState(0);
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState('');
  const [preview3d, setPreview3d] = useState(true);

  const room = friend.room;
  const queued = Boolean(friend.queueStatus?.queued);
  const name = preferences.nickname.trim() || 'Sam';
  const currentSet = PIECE_SETS.find((s) => s.id === preferences.pieceSet) ?? PIECE_SETS[0];

  useEffect(() => {
    if (!queued) {
      setQueueElapsed(0);
      return;
    }
    const start = friend.queueStatus?.startedAt ?? Date.now();
    const tick = () => setQueueElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [queued, friend.queueStatus?.startedAt]);

  function selectMode(mode: GameMode | 'quick') {
    if (room || queued) friend.leave();
    setCopied('');
    if (mode === 'quick') {
      setQuickMatchTab(true);
      setOptions((prev) => ({
        ...prev,
        mode: 'friend',
        seconds: prev.seconds || 300,
      }));
      return;
    }
    setQuickMatchTab(false);
    setOptions((prev) => ({
      ...prev,
      mode,
      seconds: mode === 'solo' ? 0 : prev.seconds || 300,
    }));
  }

  function cyclePieceSet() {
    const idx = PIECE_SETS.findIndex((s) => s.id === preferences.pieceSet);
    const next = PIECE_SETS[(idx + 1) % PIECE_SETS.length];
    onUpdatePreferences({ pieceSet: next.id });
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      window.prompt('Copy this invitation', value);
    }
  }

  function handlePrimaryPlay() {
    if (quickMatchTab) {
      void friend.joinQueue(name, { ...options, mode: 'friend' });
    } else if (options.mode === 'friend') {
      void friend.enter(name, options, null);
    } else {
      onLaunch(options);
    }
  }

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6 || friend.connecting) return;
    friend.enter(name, { ...options, mode: 'friend' }, code);
  }

  const timeSummary =
    options.series && options.escalating
      ? '5m→3m→1m'
      : options.seconds === 0
        ? 'Untimed'
        : options.seconds / 60 + ' min';
  const formatSummary = !options.series
    ? 'Single game'
    : options.escalating
      ? 'Escalating Bo3'
      : 'Best of 3';
  const botProfile = BOT_PROFILES[options.difficulty];
  const setupSummary = quickMatchTab
    ? `${timeSummary} · ${formatSummary} · Ranked Quick Match`
    : options.mode === 'bot'
      ? `${timeSummary} · ${formatSummary} · ${botProfile.name} (${options.difficulty})`
      : options.mode === 'friend'
        ? `${timeSummary} · ${formatSummary} · Online Room`
        : `${timeSummary} · ${formatSummary} · Local 2P`;

  return (
    <main className="dash-page">
      <div className="dash-shell">
        {/* Compact Dashboard Header */}
        <header className="dash-header">
          <div className="dash-heading">
            <h1>Play Hub</h1>
            <p>
              Welcome back, <b>{name}</b> · {profile.rankTitle}
              {account ? ` · ${account.rating} Elo` : ''}
            </p>
          </div>
          <div className="dash-balances" aria-label="Player balances">
            <button
              type="button"
              className="hud-pill streak"
              onClick={onOpenSettings}
              title="Win streak"
            >
              <WinStreakFlameIcon />
              <span>{profile.winStreak}</span>
            </button>
            <button
              type="button"
              className="hud-pill coins"
              onClick={onOpenSettings}
              title="Coins"
            >
              <GoldCoinIcon />
              <span>{profile.coins.toLocaleString()}</span>
            </button>
            <button type="button" className="hud-pill gems" onClick={onOpenSettings} title="Gems">
              <BlueGemIcon />
              <span>{profile.gems.toLocaleString()}</span>
            </button>
            <button
              type="button"
              className="hud-pill dash-sound"
              onClick={() => onUpdatePreferences({ soundEnabled: !preferences.soundEnabled })}
              aria-label={preferences.soundEnabled ? 'Mute sound' : 'Enable sound'}
              title={preferences.soundEnabled ? 'Mute sound' : 'Enable sound'}
            >
              {preferences.soundEnabled ? <Volume2 /> : <VolumeX />}
            </button>
          </div>
        </header>

        {/* Core 2-Column Stage: Live 3D Board Preview + 1-Click Quick-Duel Console */}
        <section className="dash-core">
          {/* Left: Live 3D Board Preview */}
          <div className="dash-card dash-board-card">
            <div className="dash-card-head">
              <h2>Your Board</h2>
              <div className="dash-chips">
                <button
                  type="button"
                  className="dash-chip"
                  aria-pressed={preview3d}
                  onClick={() => setPreview3d((v) => !v)}
                >
                  <Box />
                  {preview3d ? '3D POV' : '2D Flat'}
                </button>
                <button
                  type="button"
                  className="dash-chip"
                  onClick={cyclePieceSet}
                  title="Switch chess piece style"
                >
                  <Sparkles />
                  {currentSet.label.split(' ')[0]}
                </button>
              </div>
            </div>

            <div className="dash-board-stage" data-pov={preview3d ? '3d' : '2d'}>
              <div
                className="dash-timber"
                data-board-theme={preferences.boardTheme ?? 'emerald'}
              >
                <div className="dash-grid" data-pieces={preferences.pieceSet}>
                  {Array.from({ length: 64 }, (_, idx) => {
                    const row = Math.floor(idx / 8);
                    const col = idx % 8;
                    const dark = (row + col) % 2 === 1;
                    const highlight = (row === 6 && col === 4) || (row === 4 && col === 4);
                    const cell = PREVIEW_PIECES[`${row},${col}`];
                    return (
                      <div
                        key={idx}
                        className={
                          'dash-sq' + (dark ? ' dark' : '') + (highlight ? ' last-hl' : '')
                        }
                      >
                        {cell && (
                          <img
                            src={getPieceAssetPath(cell[0], cell[1], preferences.pieceSet)}
                            alt=""
                            draggable={false}
                            className="dash-piece"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="dash-board-foot">
              <span>{setupSummary}</span>
              <span className="dash-ready-pill">Ready</span>
            </div>
          </div>

          {/* Right: 1-Click Quick-Duel Console */}
          <div className="dash-card dash-console-card">
            <div className="dash-card-head">
              <h2>Quick Duel</h2>
              <small>{queued ? 'Searching…' : room ? 'Room Active' : '1-Click Start'}</small>
            </div>

            {/* Mode Selector Tabs */}
            <div className="dash-mode-tabs four" role="tablist" aria-label="Game mode">
              {(
                [
                  ['bot', Bot, 'Vs. Bot'],
                  ['quick', Globe, 'Find Match'],
                  ['friend', Users, 'Friend'],
                  ['solo', Swords, 'Local 2P'],
                ] as const
              ).map(([mode, Icon, label]) => {
                const selected = mode === 'quick' ? quickMatchTab : !quickMatchTab && options.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-pressed={selected}
                    className="dash-chip mode-tab"
                    onClick={() => selectMode(mode)}
                  >
                    <Icon />
                    {label}
                  </button>
                );
              })}
            </div>

            {queued ? (
              <div className="dash-well dash-room-wait">
                <p className="dash-well-lbl">Public Ranked Queue</p>
                <div className="queue-radar" role="status">
                  <Globe className="queue-spin" />
                  <strong>Finding opponent… {queueElapsed}s</strong>
                  <small>
                    {timeSummary} · {formatSummary} · {friend.queueStatus?.waitingCount ?? 1} in queue
                  </small>
                </div>
                <button
                  type="button"
                  className="danger"
                  onClick={() => friend.cancelQueue()}
                >
                  <X />
                  Cancel search
                </button>
              </div>
            ) : room ? (
              <div className="dash-well dash-room-wait">
                <p className="dash-well-lbl">Share room code</p>
                <button
                  type="button"
                  className="room-code"
                  onClick={() => copy(room.code, 'Code')}
                  aria-label={'Copy room code ' + room.code}
                >
                  {room.code}
                  {copied === 'Code' ? <Check /> : <Copy />}
                </button>
                <p role="status" className="dash-room-status">
                  {friend.offline ? 'Reconnecting…' : 'Waiting for your friend to join…'}
                </p>
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    copy(location.origin + location.pathname + '?room=' + room.code, 'Link')
                  }
                >
                  <Link />
                  {copied === 'Link' ? 'Invite link copied!' : 'Copy invite link'}
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    friend.leave();
                    setCopied('');
                  }}
                >
                  <X />
                  Cancel room
                </button>
              </div>
            ) : (
              <>
                <div className="dash-well">
                  {options.mode === 'bot' && (
                    <div className="dash-control-group">
                      <span className="dash-well-lbl">Bot Rival · {botProfile.name}</span>
                      <div className="dash-chips three">
                        {DIFFICULTIES.map((d) => (
                          <button
                            key={d.value}
                            type="button"
                            className="dash-chip"
                            aria-pressed={options.difficulty === d.value}
                            onClick={() => setOptions({ ...options, difficulty: d.value })}
                          >
                            {BOT_PROFILES[d.value].name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!(options.series && options.escalating) && (
                    <div className="dash-control-group">
                      <span className="dash-well-lbl">Time per Side</span>
                      <div className="dash-chips three">
                        {TIME_OPTIONS.map((t) => (
                          <button
                            key={t.seconds}
                            type="button"
                            className="dash-chip"
                            aria-pressed={options.seconds === t.seconds}
                            onClick={() => setOptions({ ...options, seconds: t.seconds })}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="dash-control-group">
                    <span className="dash-well-lbl">Series Format</span>
                    <div className="dash-chips three">
                      <button
                        type="button"
                        className="dash-chip"
                        aria-pressed={options.series && !options.escalating}
                        onClick={() =>
                          setOptions({ ...options, series: true, escalating: false })
                        }
                      >
                        Best of 3
                      </button>
                      <button
                        type="button"
                        className="dash-chip"
                        aria-pressed={Boolean(options.series && options.escalating)}
                        onClick={() =>
                          setOptions({
                            ...options,
                            series: true,
                            escalating: true,
                            seconds: 300,
                          })
                        }
                        title="Round 1: 5m, Round 2: 3m, Tiebreaker: 1m Sudden Death"
                      >
                        5→3→1m
                      </button>
                      <button
                        type="button"
                        className="dash-chip"
                        aria-pressed={!options.series}
                        onClick={() =>
                          setOptions({ ...options, series: false, escalating: false })
                        }
                      >
                        Single
                      </button>
                    </div>
                  </div>

                  {options.mode === 'solo' && (
                    <label className="auto dash-auto-flip">
                      <input
                        type="checkbox"
                        checked={preferences.autoFlipSolo}
                        onChange={(e) => onUpdatePreferences({ autoFlipSolo: e.target.checked })}
                      />
                      Flip board after each move
                    </label>
                  )}
                </div>

                <button
                  type="button"
                  className="primary dash-play-cta"
                  disabled={friend.connecting}
                  onClick={handlePrimaryPlay}
                >
                  {quickMatchTab ? (
                    <>
                      <Globe />
                      {friend.connecting ? 'Joining queue…' : 'Find Opponent'}
                    </>
                  ) : options.mode === 'friend' ? (
                    <>
                      <Users />
                      {friend.connecting ? 'Creating room…' : 'Create Friend Room'}
                    </>
                  ) : (
                    <>
                      <Swords />
                      Play Now
                    </>
                  )}
                </button>
              </>
            )}

            {friend.problem && (
              <p className="error" role="alert">
                {friend.problem}
              </p>
            )}
          </div>
        </section>

        {/* Bottom Strip: Daily Quests + Instant Friend Room Join */}
        <section className="dash-bottom">
          <div className="dash-card dash-quests-card">
            <div className="dash-card-head">
              <h2>Daily Quests</h2>
              <button
                type="button"
                className="dash-link-btn"
                onClick={() => onOpenSection('Quests')}
              >
                View all
              </button>
            </div>
            <div className="dash-quest-grid">
              <div
                className={
                  'dash-quest-item' +
                  ((progression.questProgress['castle-early'] ?? 0) >= 1 ? ' done' : '')
                }
              >
                <div>
                  <h3>Castle early</h3>
                  <p>Within first 10 moves</p>
                </div>
                <strong>
                  {(progression.questProgress['castle-early'] ?? 0) >= 1 ? <Check /> : '+75 XP'}
                </strong>
              </div>
              <div
                className={
                  'dash-quest-item' +
                  ((progression.questProgress['piece-hunter'] ?? 0) >= 10 ? ' done' : '')
                }
              >
                <div>
                  <h3>Piece hunter</h3>
                  <p>
                    {Math.min(10, progression.questProgress['piece-hunter'] ?? 0)} / 10 captures
                  </p>
                </div>
                <strong>
                  {(progression.questProgress['piece-hunter'] ?? 0) >= 10 ? <Check /> : '+120 XP'}
                </strong>
              </div>
            </div>
          </div>

          <form className="dash-card dash-join-card" onSubmit={handleJoinSubmit}>
            <div className="dash-card-head">
              <h2>Join Friend Room</h2>
              <small>6-Char Code</small>
            </div>
            <div className="dash-join-row">
              <input
                aria-label="Friend room code"
                autoComplete="off"
                placeholder="ENTER CODE"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
              <button
                type="submit"
                className="soft dash-join-btn"
                disabled={code.length !== 6 || friend.connecting}
              >
                {friend.connecting ? 'Joining…' : 'Join'}
              </button>
            </div>
            <p className="dash-join-hint">
              Join a friend’s open room—or paste an active match code to watch live as a spectator!
            </p>
          </form>
        </section>
      </div>
    </main>
  );
}
