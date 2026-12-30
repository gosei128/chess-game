import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileUp,
  Gift,
  Globe,
  Link,
  LogIn,
  Palette,
  ShieldCheck,
  Shuffle,
  Swords,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  getPieceAssetPath,
  KING_RATINGS,
  type AccountProfile,
  type FriendChallenge,
  type FriendEntry,
  type GameMode,
  type MatchOptions,
  type PieceColor,
  type PieceType,
} from '@arcade-chess/shared';
import type { FriendRoom } from '../../hooks/useFriendRoom';
import { usePresence } from '../../hooks/usePresence';
import type { ArcadeProfile } from '../../lib/arcadeState';
import { PIECE_SETS } from '../../lib/preferences';
import { loadDefeatedBots } from '../../lib/botEngine';
import '../../styles/king.css';
import { getOpeningById } from '../../lib/openingLessons';
import { BlueGemIcon, GoldCoinIcon, WinStreakFlameIcon } from '../hud/ArcadeIcons';
import { InlineRank } from '../hud/RankBadge';
import { QUEST_DEFS, SHOP_CATALOG, type ProgressionState, type QuestId } from '../../lib/progression';
import { getElementCenter, type RewardOrigin } from '../../lib/rewardFxBus';
import { respondFriendChallenge, sendFriendChallenge } from '../../lib/socialClient';
import type { BoardThemeId } from '@arcade-chess/shared';
import type { PreferencesProps, Section } from '../hud/TopNavBar';
import type { AuthModalMode } from '../hud/AuthModal';
import type { SocialTab } from '../hud/SocialArenaModal';
import { Dialog } from '../hud/NavOverlays';
import { ImportAnalysisDialog } from '../arena/ImportAnalysisDialog';
import '../../styles/play-lobby.css';

const SocialArenaModal = lazy(() =>
  import('../hud/SocialArenaModal').then((m) => ({ default: m.SocialArenaModal })),
);

export const defaults: MatchOptions = {
  mode: 'bot',
  series: true,
  escalating: false,
  rated: false,
  seconds: 300,
  difficulty: 'Medium',
};

interface Props extends PreferencesProps {
  initialCode: string;
  initialQueue?: 'normal' | 'rated';
  friend: FriendRoom;
  onLaunch: (options: MatchOptions) => void;
  profile: ArcadeProfile;
  account: AccountProfile | null;
  progression: ProgressionState;
  equippedOpeningId?: string | null;
  onEquipOpening?: (id: string | null) => void;
  onOpenTrapPicker?: () => void;
  onClaimQuest: (id: QuestId, origin?: RewardOrigin) => void;
  onOpenSettings: () => void;
  onOpenSection: (section: Section) => void;
  onOpenAuth: (mode: AuthModalMode) => void;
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

interface TimeControlPreset {
  seconds: MatchOptions['seconds'];
  increment: NonNullable<MatchOptions['increment']>;
  label: string;
  sub: string;
}

const TIME_GROUPS: ReadonlyArray<{
  id: 'rapid' | 'blitz' | 'bullet';
  title: string;
  hint: string;
  cols: 'two' | 'four';
  items: ReadonlyArray<TimeControlPreset>;
}> = [
  {
    id: 'rapid',
    title: 'Rapid',
    hint: 'Relaxed · Best for beginners',
    cols: 'two',
    items: [
      { seconds: 600, increment: 0, label: '10 min', sub: 'Beginner pick' },
      { seconds: 600, increment: 5, label: '10 | 5', sub: '+5s / move' },
    ],
  },
  {
    id: 'blitz',
    title: 'Blitz',
    hint: 'Fast · 3–5 min quick duels',
    cols: 'four',
    items: [
      { seconds: 300, increment: 0, label: '5 min', sub: 'Popular' },
      { seconds: 300, increment: 3, label: '5 | 3', sub: '+3s / move' },
      { seconds: 180, increment: 0, label: '3 min', sub: 'Sharp' },
      { seconds: 180, increment: 2, label: '3 | 2', sub: '+2s / move' },
    ],
  },
  {
    id: 'bullet',
    title: 'Bullet & Casual',
    hint: '1 min sprint or no clock',
    cols: 'two',
    items: [
      { seconds: 60, increment: 0, label: '1 min', sub: 'Bullet' },
      { seconds: 0, increment: 0, label: 'Untimed', sub: 'No clock' },
    ],
  },
];

function getSpeedCategory(seconds: MatchOptions['seconds']): 'Untimed' | 'Bullet' | 'Blitz' | 'Rapid' {
  if (seconds === 0) return 'Untimed';
  if (seconds === 60) return 'Bullet';
  if (seconds <= 300) return 'Blitz';
  return 'Rapid';
}

const DIFFICULTIES: ReadonlyArray<{ value: MatchOptions['difficulty']; label: string }> = [
  { value: 'Easy', label: 'Easy' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Hard', label: 'Hard' },
  { value: 'Master', label: 'Master' },
  { value: 'Grandmaster', label: 'GM' },
];

export function HomeHub({
  initialCode,
  initialQueue,
  friend,
  onLaunch,
  profile,
  account,
  progression,
  equippedOpeningId = null,
  onEquipOpening,
  onOpenTrapPicker,
  onClaimQuest,
  onOpenSettings,
  onOpenSection,
  onOpenAuth,
  preferences,
  onUpdatePreferences,
}: Props) {
  const [options, setOptions] = useState<MatchOptions>(() =>
    initialCode || initialQueue
      ? { ...defaults, mode: 'friend', rated: initialQueue === 'rated' }
      : defaults,
  );
  const [quickMatchTab, setQuickMatchTab] = useState(Boolean(initialQueue));
  const [sideChoice, setSideChoice] = useState<'w' | 'random' | 'b'>('w');
  const [queueElapsed, setQueueElapsed] = useState(0);
  const [code, setCode] = useState(initialCode);
  const [copied, setCopied] = useState('');
  const [preview3d, setPreview3d] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [socialModal, setSocialModal] = useState<SocialTab | null>(null);
  const [challengeStatus, setChallengeStatus] = useState('');
  const [challengeBusyId, setChallengeBusyId] = useState<string | null>(null);
  const pendingChallengeRef = useRef<FriendEntry | null>(null);
  const [questPage, setQuestPage] = useState(0);
  const defeatedBots = useMemo(() => new Set(loadDefeatedBots()), [progression.totalWins]);

  const QUESTS_PER_HUB_PAGE = 2;
  const orderedQuests = useMemo(() => {
    const rank = (id: QuestId, target: number) => {
      const done = (progression.questProgress[id] ?? 0) >= target;
      const claimed = progression.claimedQuests.includes(id);
      if (done && !claimed) return 0; // Claimable first
      if (!claimed) return 1; // Active next
      return 2; // Claimed last
    };
    return [...QUEST_DEFS].sort((a, b) => rank(a.id, a.target) - rank(b.id, b.target));
  }, [progression.questProgress, progression.claimedQuests]);
  const questTotalPages = Math.max(1, Math.ceil(orderedQuests.length / QUESTS_PER_HUB_PAGE));
  const safeQuestPage = Math.min(questPage, questTotalPages - 1);
  const visibleHubQuests = orderedQuests.slice(
    safeQuestPage * QUESTS_PER_HUB_PAGE,
    safeQuestPage * QUESTS_PER_HUB_PAGE + QUESTS_PER_HUB_PAGE,
  );

  const room = friend.room;
  const queued = Boolean(friend.queueStatus?.queued);
  const { presence, refreshPresence } = usePresence(!room && !queued, account?.id);
  const rated = room?.rated ?? friend.queueStatus?.rated ?? options.rated;
  const matchType = rated ? 'Rated' : 'Normal';
  const name = preferences.nickname.trim() || 'Sam';
  const currentSet = PIECE_SETS.find((s) => s.id === preferences.pieceSet) ?? PIECE_SETS[0];

  // Dispatch direct challenge once the host's waiting room code is created.
  useEffect(() => {
    const target = pendingChallengeRef.current;
    if (!target || !room?.code || room.names.length !== 1) return;
    pendingChallengeRef.current = null;
    void sendFriendChallenge(target.id, room.code, room.options).then((res) => {
      if (res.ok) {
        setChallengeStatus(`Challenge sent to ${target.nickname}! Waiting for them to accept…`);
      } else {
        setChallengeStatus(res.error ?? 'Could not send challenge — share the room code below.');
      }
    });
  }, [room?.code, room?.names.length, room?.options]);

  useEffect(() => {
    if (!room) setChallengeStatus('');
  }, [room]);

  function handleSpectateRoom(roomCode: string) {
    setSocialModal(null);
    void friend.enter(name, { ...options, mode: 'friend', rated: false }, roomCode);
  }

  function handleChallengeFriend(target: FriendEntry) {
    setSocialModal(null);
    setQuickMatchTab(false);
    const resolvedColor: PieceColor =
      sideChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;
    const nextOpts: MatchOptions = {
      ...options,
      mode: 'friend',
      seconds: options.seconds || 300,
      playerColor: resolvedColor,
    };
    setOptions(nextOpts);
    pendingChallengeRef.current = target;
    setChallengeStatus(`Opening room for ${target.nickname}…`);
    void friend.enter(name, nextOpts, null);
  }

  async function handleRespondChallenge(ch: FriendChallenge, accept: boolean) {
    setChallengeBusyId(ch.id);
    const res = await respondFriendChallenge(ch.id, accept);
    setChallengeBusyId(null);
    void refreshPresence();
    if (accept && res.ok && res.challenge) {
      void friend.enter(
        name,
        { ...res.challenge.options, mode: 'friend' },
        res.challenge.roomCode,
      );
    }
  }

  const incomingChallenges = !room && !queued ? presence?.incomingChallenges ?? [] : [];
  const pendingSocialAlerts =
    (presence?.pendingFriendRequests ?? 0) + incomingChallenges.length;
  const presenceTooltip = presence
    ? `${presence.online} larpers online · ${presence.playing} playing · ${presence.queued} in queue — Click for Live Matches & Friends`
    : 'Live Arena & Friends';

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

  const ownedBoardThemes = SHOP_CATALOG.filter(
    (item) => item.category === 'boards' && progression.ownedIds.includes(item.id),
  );
  const currentBoardTheme =
    ownedBoardThemes.find((t) => t.value === (preferences.boardTheme ?? 'emerald')) ??
    ownedBoardThemes[0];

  function cycleBoardTheme() {
    if (ownedBoardThemes.length < 2) {
      onOpenSection('Shop');
      return;
    }
    const idx = ownedBoardThemes.findIndex(
      (t) => t.value === (preferences.boardTheme ?? 'emerald'),
    );
    const next = ownedBoardThemes[(idx + 1) % ownedBoardThemes.length];
    onUpdatePreferences({ boardTheme: next.value as BoardThemeId });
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
      return;
    }
    const resolvedColor: PieceColor =
      sideChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;
    if (options.mode === 'friend') {
      void friend.enter(name, { ...options, playerColor: resolvedColor }, null);
    } else if (options.mode === 'bot') {
      onLaunch({ ...options, playerColor: resolvedColor });
    } else {
      onLaunch(options);
    }
  }

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6 || friend.connecting) return;
    void friend.enter(name, { ...options, mode: 'friend', rated: false }, code);
  }

  const speedCategory =
    options.series && options.escalating ? 'Escalating' : getSpeedCategory(options.seconds);
  const timeSummary =
    options.series && options.escalating
      ? '5m→3m→1m'
      : options.seconds === 0
        ? 'Untimed'
        : options.increment
          ? `${options.seconds / 60} | ${options.increment}`
          : options.seconds / 60 + ' min';
  const timeBadgeSummary =
    options.series && options.escalating
      ? '5m→3m→1m'
      : options.seconds === 0
        ? 'Untimed'
        : `${timeSummary} ${speedCategory}`;
  const formatSummary = !options.series
    ? 'Single game'
    : options.escalating
      ? 'Escalating Bo3'
      : 'Best of 3';
  const kingRating = KING_RATINGS[options.difficulty];
  const sideSummary =
    sideChoice === 'w' ? 'White' : sideChoice === 'b' ? 'Black' : 'Random side';
  const showSideChoice = options.mode === 'bot' || (options.mode === 'friend' && !quickMatchTab);
  const setupSummary = quickMatchTab
    ? `${timeBadgeSummary} · ${formatSummary} · ${matchType} match`
    : options.mode === 'bot'
      ? `${timeBadgeSummary} · ${formatSummary} · King (${options.difficulty}) · ${sideSummary}`
      : options.mode === 'friend'
        ? `${timeBadgeSummary} · ${formatSummary} · ${matchType} room · ${sideSummary}`
        : `${timeBadgeSummary} · ${formatSummary} · Local 2P`;

  return (
    <main className="dash-page">
      <div className="dash-shell">
        {/* Compact Dashboard Header */}
        <header className="dash-header">
          <div className="dash-heading">
            <h1>Welcome, {name}</h1>
            <p className="dash-rank-line">
              <InlineRank rating={account?.rating ?? profile.rating} />
              {account ? ` · ${account.rating}${account.provisional ? '?' : ''} Elo` : ''}
              {account?.kind === 'guest' ? ' (Guest)' : ''}
            </p>
          </div>
          <div className="dash-balances" aria-label="Player balances">
            <button
              type="button"
              className="presence-text-link"
              onClick={() => setSocialModal(pendingSocialAlerts > 0 ? 'friends' : 'live')}
              title={presenceTooltip}
              aria-label={presenceTooltip}
            >
              <span>{presence ? `${presence.online} larpers online` : 'Live arena'}</span>
              {pendingSocialAlerts > 0 && (
                <em className="presence-alert-badge">{pendingSocialAlerts}</em>
              )}
            </button>
            <button
              type="button"
              className={'hud-pill account-pill' + (account?.kind === 'registered' ? ' signed' : '')}
              onClick={() => {
                if (account?.kind === 'registered') {
                  onOpenSection('Profile');
                } else {
                  onOpenAuth(account?.kind === 'guest' ? 'register' : 'login');
                }
              }}
              title={
                account?.kind === 'registered'
                  ? `Signed in as @${account.username} · Open Profile & Match History`
                  : 'Sign in or save your Guest Elo & cosmetics'
              }
            >
              {account?.kind === 'registered' ? (
                <>
                  <ShieldCheck />
                  <span>
                    @{account.username} · {account.rating}
                  </span>
                </>
              ) : (
                <>
                  <LogIn />
                  <span>{account?.kind === 'guest' ? 'Save Elo' : 'Sign In'}</span>
                </>
              )}
            </button>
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
              data-reward-target="coins"
              onClick={onOpenSettings}
              title="Coins"
            >
              <GoldCoinIcon />
              <span>{profile.coins.toLocaleString()}</span>
            </button>
            <button
              type="button"
              className="hud-pill gems"
              data-reward-target="gems"
              onClick={onOpenSettings}
              title="Gems"
            >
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

        {incomingChallenges.length > 0 && (
          <div className="incoming-challenge-bar" role="alert">
            <div className="incoming-challenge-copy">
              <Swords />
              <span>
                <b>{incomingChallenges[0].fromNickname}</b> ({incomingChallenges[0].fromRating} Elo)
                challenged you ·{' '}
                {incomingChallenges[0].options.seconds === 0
                  ? 'Untimed'
                  : `${incomingChallenges[0].options.seconds / 60}m${incomingChallenges[0].options.increment ? `+${incomingChallenges[0].options.increment}` : ''}`}{' '}
                · {incomingChallenges[0].options.rated ? 'Rated' : 'Normal'}
                {incomingChallenges[0].options.series ? ' · Bo3' : ''}
              </span>
            </div>
            <div className="incoming-challenge-actions">
              <button
                type="button"
                className="primary"
                disabled={challengeBusyId === incomingChallenges[0].id}
                onClick={() => void handleRespondChallenge(incomingChallenges[0], true)}
              >
                <Check /> Accept
              </button>
              <button
                type="button"
                className="soft"
                disabled={challengeBusyId === incomingChallenges[0].id}
                onClick={() => void handleRespondChallenge(incomingChallenges[0], false)}
              >
                <X /> Decline
              </button>
            </div>
          </div>
        )}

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
                  {currentSet.label.split(' ')[0]}
                </button>
                <button
                  type="button"
                  className="dash-chip"
                  onClick={cycleBoardTheme}
                  title={
                    ownedBoardThemes.length > 1
                      ? 'Cycle unlocked board themes'
                      : 'Unlock more board themes in Shop'
                  }
                >
                  <Palette />
                  {currentBoardTheme?.name.split(' ')[0] ?? 'Theme'}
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
                    const flipped = showSideChoice && sideChoice === 'b';
                    const srcRow = flipped ? 7 - row : row;
                    const srcCol = flipped ? 7 - col : col;
                    const highlight = (srcRow === 6 && srcCol === 4) || (srcRow === 4 && srcCol === 4);
                    const cell = PREVIEW_PIECES[`${srcRow},${srcCol}`];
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
              <div className="dash-board-foot-right">
                <button
                  type="button"
                  className="dash-chip"
                  onClick={() => setImportOpen(true)}
                  title="Paste any PGN or FEN to analyze with Stockfish 19"
                >
                  <FileUp />
                  PGN / FEN
                </button>
                <span className="dash-ready-pill">Ready</span>
              </div>
            </div>
          </div>

          {/* Right: Play Lobby (Left Mode Rail + Categorized Chess.com Time Grid) */}
          <div className="dash-card dash-console-card">
            <div className="dash-card-head">
              <h2>Play Lobby</h2>
              <small>
                {queued ? 'Searching…' : room ? 'Room Active' : timeBadgeSummary}
              </small>
            </div>

            <div className="lobby-split">
              {/* Left Mode Rail */}
              <div className="lobby-rail" role="tablist" aria-label="How you play">
                {(
                  [
                    ['bot', Crown, 'Play King', `${options.difficulty} · ${kingRating}`],
                    ['quick', Globe, 'Find Match', 'Online PvP'],
                    ['friend', Users, 'Friend Room', 'Invite link'],
                    ['solo', Swords, 'Local 2P', 'Same device'],
                  ] as const
                ).map(([mode, Icon, label, sub]) => {
                  const selected =
                    mode === 'quick' ? quickMatchTab : !quickMatchTab && options.mode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-pressed={selected}
                      className={'lobby-rail-btn' + (selected ? ' active' : '')}
                      disabled={friend.connecting}
                      onClick={() => selectMode(mode)}
                    >
                      <span className="lobby-rail-top">
                        <Icon />
                        <strong>{label}</strong>
                        {mode === 'quick' && (presence?.queued ?? 0) > 0 && !queued && (
                          <em
                            className="queue-count-badge"
                            title={`${presence!.queued} waiting in matchmaking`}
                          >
                            {presence!.queued}
                          </em>
                        )}
                      </span>
                      <small>{sub}</small>
                    </button>
                  );
                })}
              </div>

              {/* Right Setup Pane */}
              <div className="lobby-pane" inert={friend.connecting}>
                {queued ? (
                  <div className="dash-room-wait">
                    <p className="dash-well-lbl">
                      {matchType} match · {rated ? 'Ranked PvP' : 'No Elo change'}
                    </p>
                    <div className="queue-radar" role="status">
                      <Globe className="queue-spin" />
                      <strong>Finding opponent… {queueElapsed}s</strong>
                      <small>
                        {timeBadgeSummary} · {formatSummary} ·{' '}
                        {friend.queueStatus?.waitingCount ?? 1} in queue
                      </small>
                    </div>
                    <button type="button" className="danger" onClick={() => friend.cancelQueue()}>
                      <X />
                      Cancel search
                    </button>
                  </div>
                ) : room ? (
                  <div className="dash-room-wait">
                    <p className="dash-well-lbl">
                      {matchType} room · You play{' '}
                      {room.options.playerColor === 'b' ? 'Black' : 'White'}
                    </p>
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
                      {friend.offline
                        ? 'Reconnecting…'
                        : challengeStatus || 'Waiting for your friend to join…'}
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
                    {/* Mode-Specific Controls */}
                    {options.mode === 'bot' && (
                      <div className="dash-control-group king-setup" role="group" aria-label="King difficulty">
                        <div className="king-setup-head">
                          <img src="/king/portrait.webp" alt="" />
                          <div>
                            <strong>King</strong>
                            <span>{options.difficulty} · {kingRating} Elo</span>
                          </div>
                          <small><Trophy size={14} /> {defeatedBots.size}/{DIFFICULTIES.length} levels won</small>
                        </div>
                        <span className="dash-well-lbl">Difficulty</span>
                        <div className="dash-chips bot-ladder">
                          {DIFFICULTIES.map((d) => {
                            const elo = KING_RATINGS[d.value];
                            const beaten = defeatedBots.has(d.value);
                            return (
                              <button
                                key={d.value}
                                type="button"
                                className={'dash-chip bot-chip' + (beaten ? ' beaten' : '')}
                                aria-pressed={options.difficulty === d.value}
                                aria-label={`${d.value} · ${elo} Elo${beaten ? ' · Won' : ''}`}
                                title={`${d.value} · ${elo} Elo${beaten ? ' · Won' : ''}`}
                                onClick={() => setOptions({ ...options, difficulty: d.value })}
                              >
                                <span>{d.label}</span>
                                <small>
                                  {beaten ? '✓ ' : ''}
                                  {elo}
                                </small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {options.mode === 'friend' && (
                      <div className="dash-control-group" role="group" aria-label="Match type">
                        <div className="dash-rating-label">
                          <span className="dash-well-lbl">Match Type</span>
                          <span aria-live="polite">
                            {rated
                              ? options.series
                                ? 'Elo after the series'
                                : 'Affects your rank'
                              : 'No Elo change'}
                          </span>
                        </div>
                        <div className="dash-chips two">
                          <button
                            type="button"
                            className="dash-chip"
                            aria-pressed={!options.rated}
                            onClick={() => setOptions({ ...options, rated: false })}
                          >
                            <ShieldCheck /> Normal
                          </button>
                          <button
                            type="button"
                            className="dash-chip"
                            aria-pressed={Boolean(options.rated)}
                            onClick={() => setOptions({ ...options, rated: true })}
                            title={
                              quickMatchTab
                                ? 'Counts toward your PvP rank'
                                : 'At least 4 half-moves, up to 3 rated matches per friend in 24 hours'
                            }
                          >
                            <Trophy /> Rated
                          </button>
                        </div>
                      </div>
                    )}

                    {options.mode === 'solo' && (
                      <label className="auto dash-auto-flip">
                        <input
                          type="checkbox"
                          checked={preferences.autoFlipSolo}
                          onChange={(e) => onUpdatePreferences({ autoFlipSolo: e.target.checked })}
                        />
                        Flip board automatically after each move
                      </label>
                    )}

                    {/* Categorized Chess.com Time Control Grid */}
                    {options.series && options.escalating ? (
                      <div className="lobby-escalating-note" role="status">
                        <div className="lobby-time-head">
                          <span className="speed-tier-tag blitz">Escalating Bo3</span>
                          <small>Round 1: 5m · Round 2: 3m · Tiebreak: 1m</small>
                        </div>
                        <p>
                          Speed ramps up from Blitz to Bullet if the match goes to a deciding third
                          round.
                        </p>
                      </div>
                    ) : (
                      <div className="lobby-time-grid" role="group" aria-label="Game speed">
                        {TIME_GROUPS.map((group) => (
                          <div key={group.id} className="lobby-time-row">
                            <div className="lobby-time-head">
                              <span className={'speed-tier-tag ' + group.id}>{group.title}</span>
                              <small>{group.hint}</small>
                            </div>
                            <div className={'lobby-time-btns ' + group.cols}>
                              {group.items.map((t) => {
                                const active =
                                  options.seconds === t.seconds &&
                                  (options.increment ?? 0) === t.increment;
                                return (
                                  <button
                                    key={`${t.seconds}-${t.increment}`}
                                    type="button"
                                    className="lobby-tc-btn"
                                    aria-pressed={active}
                                    onClick={() =>
                                      setOptions({
                                        ...options,
                                        seconds: t.seconds,
                                        increment: t.increment,
                                      })
                                    }
                                  >
                                    <span>{t.label}</span>
                                    <small>{t.sub}</small>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Compact Series Format & Side Controls */}
                    <div className="lobby-meta-grid">
                      <div className="dash-control-group">
                        <span className="dash-well-lbl">Series Format</span>
                        <div className="dash-chips three">
                          <button
                            type="button"
                            className="dash-chip lobby-compact-chip"
                            aria-pressed={!options.series}
                            onClick={() =>
                              setOptions({ ...options, series: false, escalating: false })
                            }
                          >
                            Single
                          </button>
                          <button
                            type="button"
                            className="dash-chip lobby-compact-chip"
                            aria-pressed={options.series && !options.escalating}
                            onClick={() =>
                              setOptions({ ...options, series: true, escalating: false })
                            }
                          >
                            Best of 3
                          </button>
                          <button
                            type="button"
                            className="dash-chip lobby-compact-chip"
                            aria-pressed={Boolean(options.series && options.escalating)}
                            onClick={() =>
                              setOptions({
                                ...options,
                                series: true,
                                escalating: true,
                                seconds: 300,
                                increment: 0,
                              })
                            }
                            title="Round 1: 5m, Round 2: 3m, Tiebreaker: 1m Sudden Death"
                          >
                            5→3→1m
                          </button>
                        </div>
                      </div>

                      {showSideChoice && (
                        <div className="dash-control-group" role="group" aria-label="Play as color">
                          <span className="dash-well-lbl">Play As</span>
                          <div className="dash-chips three">
                            <button
                              type="button"
                              className="dash-chip side-chip lobby-compact-chip"
                              aria-pressed={sideChoice === 'w'}
                              onClick={() => setSideChoice('w')}
                            >
                              <img
                                className="side-chip-piece"
                                src={getPieceAssetPath('w', 'k', preferences.pieceSet)}
                                alt=""
                                draggable={false}
                              />
                              White
                            </button>
                            <button
                              type="button"
                              className="dash-chip side-chip lobby-compact-chip"
                              aria-pressed={sideChoice === 'random'}
                              onClick={() => setSideChoice('random')}
                            >
                              <Shuffle />
                              Random
                            </button>
                            <button
                              type="button"
                              className="dash-chip side-chip lobby-compact-chip"
                              aria-pressed={sideChoice === 'b'}
                              onClick={() => setSideChoice('b')}
                            >
                              <img
                                className="side-chip-piece"
                                src={getPieceAssetPath('b', 'k', preferences.pieceSet)}
                                alt=""
                                draggable={false}
                              />
                              Black
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Equipped Opening Trap Strip (Active in Normal Play, Disabled in Rated) */}
                    {(() => {
                      const equippedTrap = getOpeningById(equippedOpeningId);
                      const isRatedSetup = options.mode === 'friend' && Boolean(options.rated);
                      if (equippedTrap) {
                        return (
                          <div className={'hub-trap-strip' + (isRatedSetup ? ' muted' : '')}>
                            <div className="hub-trap-info">
                              <img
                                className="hub-trap-piece"
                                src={getPieceAssetPath(equippedTrap.side, 'n', preferences.pieceSet)}
                                alt=""
                                draggable={false}
                              />
                              <div className="hub-trap-copy">
                                <strong>{equippedTrap.name}</strong>
                                <small>
                                  {isRatedSetup
                                    ? 'Disabled in Rated games · Normal play only'
                                    : `${equippedTrap.side === 'w' ? 'White' : 'Black'} · Active in Normal Play`}
                                </small>
                              </div>
                            </div>
                            <div className="hub-trap-btns">
                              {onOpenTrapPicker && (
                                <button
                                  type="button"
                                  className="dash-chip"
                                  onClick={onOpenTrapPicker}
                                >
                                  Swap
                                </button>
                              )}
                              {onEquipOpening && (
                                <button
                                  type="button"
                                  className="dash-chip"
                                  onClick={() => onEquipOpening(null)}
                                  aria-label="Unequip trap"
                                  title="Unequip trap"
                                >
                                  <X />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      }
                      if (!onOpenTrapPicker) return null;
                      return (
                        <button
                          type="button"
                          className="hub-trap-empty"
                          onClick={onOpenTrapPicker}
                        >
                          <span>Equip an Opening Trap for Normal Play</span>
                          <ChevronRight />
                        </button>
                      );
                    })()}
                  </>
                )}
              </div>
            </div>

            {!queued && !room && (
              <div className="dash-cta-row">
                <button
                  type="button"
                  className="primary dash-play-cta"
                  disabled={friend.connecting}
                  onClick={handlePrimaryPlay}
                >
                  {quickMatchTab ? (
                    <>
                      <Globe />
                      {friend.connecting
                        ? 'Joining queue…'
                        : `Find ${timeBadgeSummary} ${matchType} Match`}
                    </>
                  ) : options.mode === 'friend' ? (
                    <>
                      <Users />
                      {friend.connecting
                        ? 'Creating room…'
                        : `Create ${timeBadgeSummary} Room`}
                    </>
                  ) : options.mode === 'bot' ? (
                    <>
                      <Swords />
                      {`Play King · ${timeBadgeSummary}`}
                    </>
                  ) : (
                    <>
                      <Swords />
                      {`Start Local 2P · ${timeBadgeSummary}`}
                    </>
                  )}
                </button>
                {options.mode === 'friend' && !quickMatchTab && (
                  <button
                    type="button"
                    className="soft dash-invite-friend-btn"
                    onClick={() => setSocialModal('friends')}
                    title="Challenge an online friend directly"
                  >
                    <UserPlus />
                    Friends
                  </button>
                )}
              </div>
            )}

            {friend.problem && (
              <p className="error" role="alert">
                {friend.problem}
              </p>
            )}
          </div>
        </section>

        {/* Bottom Strip: Daily Quests (2 per page) + Instant Friend Room Join */}
        <section className="dash-bottom">
          <div className="dash-card dash-quests-card">
            <div className="dash-card-head">
              <div className="dash-quests-title inline-flex items-baseline gap-2.5">
                <h2>Daily Quests</h2>
                <small>
                  {(() => {
                    const claimable = QUEST_DEFS.filter(
                      (q) =>
                        (progression.questProgress[q.id] ?? 0) >= q.target &&
                        !progression.claimedQuests.includes(q.id),
                    ).length;
                    if (claimable > 0) return `${claimable} Ready`;
                    return `${progression.claimedQuests.length}/${QUEST_DEFS.length} Claimed`;
                  })()}
                </small>
              </div>
              {questTotalPages > 1 && (
                <div
                  className="dash-quest-pager inline-flex items-center gap-1.5"
                  role="navigation"
                  aria-label="Daily quests pages"
                >
                  <button
                    type="button"
                    className="dash-pager-btn !w-7 !h-7 !min-h-7 !p-0 rounded-lg border-2 border-[#090f24] bg-[#243b82] text-[#eef4ff]"
                    disabled={safeQuestPage <= 0}
                    onClick={() => setQuestPage((p) => Math.max(0, p - 1))}
                    aria-label="Previous quests"
                  >
                    <ChevronLeft />
                  </button>
                  <span
                    className="dash-pager-label min-w-[34px] text-center font-mono text-xs font-bold text-[#ffd565]"
                    aria-live="polite"
                  >
                    {safeQuestPage + 1} / {questTotalPages}
                  </span>
                  <button
                    type="button"
                    className="dash-pager-btn !w-7 !h-7 !min-h-7 !p-0 rounded-lg border-2 border-[#090f24] bg-[#243b82] text-[#eef4ff]"
                    disabled={safeQuestPage >= questTotalPages - 1}
                    onClick={() => setQuestPage((p) => Math.min(questTotalPages - 1, p + 1))}
                    aria-label="Next quests"
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
            </div>
            <div className="dash-quest-grid">
              {visibleHubQuests.map((q) => {
                const current = Math.min(q.target, progression.questProgress[q.id] ?? 0);
                const completed = current >= q.target;
                const claimed = progression.claimedQuests.includes(q.id);
                const pct = Math.round((current / q.target) * 100);

                return (
                  <div
                    key={q.id}
                    className={
                      'dash-quest-item' +
                      (claimed ? ' claimed' : completed ? ' done' : '')
                    }
                  >
                    <div className="dash-quest-info">
                      <div className="dash-quest-top">
                        <h3>{q.title}</h3>
                        <span className="dash-quest-count">
                          {current}/{q.target}
                        </span>
                      </div>
                      <p>{q.desc}</p>
                      <progress value={pct} max={100} aria-label={`${q.title} progress`} />
                      <div className="dash-quest-rewards">
                        <span>+{q.xp} XP</span>
                        <span>
                          <GoldCoinIcon />+{q.coins}
                        </span>
                        {q.gems && (
                          <span>
                            <BlueGemIcon />+{q.gems}
                          </span>
                        )}
                      </div>
                    </div>

                    {claimed ? (
                      <strong className="claimed" aria-label="Claimed">
                        <Check />
                      </strong>
                    ) : completed ? (
                      <button
                        type="button"
                        className="primary dash-quest-claim"
                        onClick={(e) => onClaimQuest(q.id, getElementCenter(e.currentTarget))}
                      >
                        <Gift />
                        Claim
                      </button>
                    ) : (
                      <strong>+{q.xp} XP</strong>
                    )}
                  </div>
                );
              })}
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
                disabled={code.length !== 6 || friend.connecting || queued || !!room}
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
      {friend.ratedInvite && (
        <Dialog title="Join a rated room?" onClose={friend.leave}>
          <p>Room {friend.ratedInvite} affects your PvP rank. In best of three, Elo changes once when a player wins twice.</p>
          <button className="primary" onClick={() =>
            friend.enter(name, { ...options, mode: 'friend', rated: true }, friend.ratedInvite)
          }>
            <Trophy /> Join Rated
          </button>
          <button className="soft" onClick={friend.leave}>Cancel</button>
        </Dialog>
      )}
      {importOpen && (
        <ImportAnalysisDialog
          preferences={preferences}
          onClose={() => setImportOpen(false)}
        />
      )}
      {socialModal && (
        <Suspense fallback={null}>
          <SocialArenaModal
            initialTab={socialModal}
            account={account}
            presence={presence}
            onClose={() => setSocialModal(null)}
            onSpectate={handleSpectateRoom}
            onChallengeFriend={handleChallengeFriend}
            onOpenAuth={onOpenAuth}
            onPresenceDirty={() => void refreshPresence()}
          />
        </Suspense>
      )}
    </main>
  );
}
