import { changeViewer } from './lib/queryCache';
import { readPlayerValue, writePlayerValue } from './lib/playerStorage';
import { retrySync } from './lib/retrySync';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOpenRatedSeries, isOpenRatedSingle } from '@arcade-chess/shared';
import type {
  AccountProfile,
  BoardThemeId,
  FriendChallenge,
  FriendEntry,
  LiveFriendRequestPush,
  MatchOptions,
  PennantFrameId,
  TrailFxId,
  UserPreferences,
} from '@arcade-chess/shared';
import { type Section } from './components/hud/TopNavBar';
import { SidebarNav } from './components/hud/SidebarNav';
import type { AuthModalMode } from './components/hud/AuthModal';
import { Dialog } from './components/hud/NavOverlays';
import {
  DuelInviteBanner,
  type OutgoingDuelInvite,
} from './components/hud/DuelInviteBanner';
import { RewardClaimOverlay } from './components/hud/RewardClaimOverlay';
import { emitRewardClaim, getElementCenter, type RewardOrigin } from './lib/rewardFxBus';
import { loadPreferences, savePreferences } from './lib/preferences';
import { applyXpReward, loadArcadeProfile, saveArcadeProfile } from './lib/arcadeState';
import {
  claimServerQuest,
  ensureGuestSession,
  fetchAuthSession,
  fetchServerProgress,
  purchaseServerShopItem,
  recordServerBotMatch,
  saveServerProgress,
  triggerAchievementEvent,
  updateServerProfile,
} from './lib/accountClient';
import {
  cancelFriendChallenge,
  respondFriendChallenge,
  respondFriendRequest,
  sendFriendChallenge,
} from './lib/socialClient';
import {
  QUEST_DEFS,
  advanceQuest,
  getTodayKey,
  loadProgression,
  saveProgression,
  type QuestId,
  type ShopItem,
} from './lib/progression';
import { soundEngine } from './lib/sfx';
import {
  getOpeningById,
  loadEquippedOpeningId,
  saveEquippedOpeningId,
} from './lib/openingLessons';
import { useChallengeInvites } from './hooks/useChallengeInvites';
import { useFriendRoom } from './hooks/useFriendRoom';

const SoloArena = lazy(() =>
  import('./components/arena/SoloArena').then((m) => ({ default: m.SoloArena })),
);
const HomeHub = lazy(() =>
  import('./components/hub/HomeHub').then((m) => ({ default: m.HomeHub })),
);
const LandingPage = lazy(() =>
  import('./components/hub/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const AuthModal = lazy(() =>
  import('./components/hud/AuthModal').then((m) => ({ default: m.AuthModal })),
);

const SettingsPage = lazy(() =>
  import('./components/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ShopPage = lazy(() =>
  import('./components/pages/ShopPage').then((m) => ({ default: m.ShopPage })),
);
const LeaderboardsPage = lazy(() =>
  import('./components/pages/CollectionPages').then((m) => ({ default: m.LeaderboardsPage })),
);
const PuzzlePage = lazy(() =>
  import('./components/pages/PuzzlePage').then((m) => ({ default: m.PuzzlePage })),
);
const ProfilePage = lazy(() =>
  import('./components/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const PlayerProfilePage = lazy(() =>
  import('./components/pages/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage })),
);

function readPlayerHash(): string | null {
  if (!location.hash.startsWith('#player/')) return null;
  const raw = decodeURIComponent(location.hash.slice('#player/'.length)).trim();
  return raw || null;
}

const invite =
  new URLSearchParams(location.search)
    .get('room')
    ?.toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || '';

const TRAP_KEY = 'arcade-chess:trap-mastery:v1';
const RUSH_KEY = 'arcade-chess:puzzle-rush-best:v1';
const SESSION_HINT_KEY = 'arcade-chess:has-session:v1';
const EMPTY_CHALLENGES: FriendChallenge[] = [];

function readInitialEnteredHub(): boolean {
  if (invite) return true;
  try {
    if (window.sessionStorage.getItem('arcade-chess:room-session:v1')) return true;
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionHint(active: boolean) {
  try {
    if (active) window.localStorage.setItem(SESSION_HINT_KEY, '1');
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [preferences, setPreferences] = useState(loadPreferences);
  const [profile, setProfile] = useState(loadArcadeProfile);
  const [pendingDisplay, setPendingDisplay] = useState({ diamonds: 0, xp: 0 });
  const pendingResetTimerRef = useRef<number | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [progression, setProgression] = useState(loadProgression);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [enteredHub, setEnteredHub] = useState<boolean>(readInitialEnteredHub);
  const [authModal, setAuthModal] = useState<AuthModalMode | null>(null);
  const [muted, setMuted] = useState(false);
  const [viewedPlayerId, setViewedPlayerId] = useState<string | null>(() => readPlayerHash());
  const [playerBackSection, setPlayerBackSection] = useState<Section | null>(null);
  const [friendsRefresh, setFriendsRefresh] = useState(0);
  const [outgoingInvite, setOutgoingInvite] = useState<OutgoingDuelInvite | null>(null);
  const [busyChallengeId, setBusyChallengeId] = useState<string | null>(null);
  const [busyFriendReqId, setBusyFriendReqId] = useState<string | null>(null);
  const accountId = account?.id ?? null;
  const owner = useRef<string | null>(null);
  const [trapMastery, setTrapMastery] = useState(() => readPlayerValue<Record<string, number>>(TRAP_KEY, null, {}));
  const [puzzleRushBest, setPuzzleRushBest] = useState(() => readPlayerValue<number>(RUSH_KEY, null, 0));
  const [equippedOpeningId, setEquippedOpeningId] = useState(() => loadEquippedOpeningId(null));
  const [progressHydratedFor, setProgressHydratedFor] = useState<string | null>(null);
  const lastSyncedProgressRef = useRef<string>('');
  const [inviteNotice, setInviteNotice] = useState<{
    id: number;
    kind: 'info' | 'error';
    text: string;
  } | null>(null);
  const pendingOutgoingTargetRef = useRef<FriendEntry | null>(null);
  const inviteNoticeTimerRef = useRef<number | null>(null);
  const [section, setSection] = useState<Section | 'Settings' | 'PlayerProfile' | 'Leave' | null>(() =>
    location.hash === '#settings'
      ? 'Settings'
      : readPlayerHash()
        ? 'PlayerProfile'
        : null,
  );
  const [options, setOptions] = useState<MatchOptions | null>(null);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(1);
  const [seriesId, setSeriesId] = useState(0);
  const [initialQueue, setInitialQueue] = useState<'normal' | 'rated'>();
  const [lostFirstPoint, setLostFirstPoint] = useState(false);
  const [wins, setWins] = useState<[number, number]>([0, 0]);

  const applyServerAccount = useCallback((next: AccountProfile | null) => {
    const id = next?.id ?? null;
    if (owner.current !== id) {
      owner.current = id;
      changeViewer(id);
      lastSyncedProgressRef.current = '';
      setProgressHydratedFor(null);
      setProfile(loadArcadeProfile(id));
      setProgression(loadProgression(id));
      setPreferences(loadPreferences(id));
      setTrapMastery(readPlayerValue<Record<string, number>>(TRAP_KEY, id, {}));
      setPuzzleRushBest(readPlayerValue<number>(RUSH_KEY, id, 0));
      setEquippedOpeningId(loadEquippedOpeningId(id));
      setPendingDisplay({ diamonds: 0, xp: 0 });
      setOutgoingInvite(null);
      pendingOutgoingTargetRef.current = null;
      setInviteNotice(null);
    }
    setAccount(next);
    if (!next) return;
    setProfile((prev) => ({
      ...prev,
      level: next.level,
      xp: next.xp,
      xpToNext: Math.max(250, Math.round(250 * Math.pow(1.12, Math.max(0, next.level - 1)))),
      diamonds: next.diamonds,
      botWinStreak: next.botWinStreak,
      winStreak: next.winStreak,
      rating: next.rating,
    }));
    setProgression((prev) => ({
      ...prev,
      ownedIds: next.ownedIds,
      totalWins: Math.max(prev.totalWins, next.wins),
    }));
    setPreferences((prev) =>
      prev.nickname === next.nickname && prev.champion === next.champion
        ? prev
        : { ...prev, nickname: next.nickname, champion: next.champion },
    );
  }, []);

  const friend = useFriendRoom(preferences.champion, applyServerAccount);
  const room = friend.room;
  const online = room?.names.length === 2;
  const match = online ? room.options : options;
  const atRisk = !!room && !friend.spectator && (isOpenRatedSeries(room) || isOpenRatedSingle(room));

  const showInviteNotice = useCallback((kind: 'info' | 'error', text: string) => {
    setInviteNotice({ id: Date.now(), kind, text });
    if (inviteNoticeTimerRef.current) window.clearTimeout(inviteNoticeTimerRef.current);
    inviteNoticeTimerRef.current = window.setTimeout(() => {
      inviteNoticeTimerRef.current = null;
      setInviteNotice(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (inviteNoticeTimerRef.current) window.clearTimeout(inviteNoticeTimerRef.current);
    };
  }, []);

  const {
    incomingChallenges,
    incomingFriendRequests,
    achievementToasts,
    declinedEvent,
    acceptedFriendEvent,
    friendsPulse,
    clearDeclinedEvent,
    clearAcceptedFriendEvent,
    removeLocalChallenge,
    removeLocalFriendRequest,
    dismissAchievementToast,
    pushAchievementToast,
  } = useChallengeInvites(
    account?.kind === 'registered',
    account?.id,
    preferences.soundEnabled,
  );

  // Refresh friend cards immediately when SSE signals friend request/accept/online changes
  useEffect(() => {
    if (friendsPulse > 0) setFriendsRefresh((n) => n + 1);
  }, [friendsPulse]);

  useEffect(() => {
    if (!acceptedFriendEvent) return;
    clearAcceptedFriendEvent();
    showInviteNotice('info', `${acceptedFriendEvent.byNickname} accepted your friend request!`);
  }, [acceptedFriendEvent, clearAcceptedFriendEvent, showInviteNotice]);

  const handleAcceptLiveFriendRequest = useCallback(
    async (req: LiveFriendRequestPush) => {
      setBusyFriendReqId(req.fromUserId);
      const res = await respondFriendRequest(req.fromUserId, true);
      setBusyFriendReqId(null);
      removeLocalFriendRequest(req.fromUserId);
      if (res.ok) {
        setFriendsRefresh((n) => n + 1);
        showInviteNotice('info', `You and ${req.fromNickname} are now friends!`);
      } else {
        showInviteNotice('error', res.error ?? 'Could not accept friend request.');
      }
    },
    [removeLocalFriendRequest, showInviteNotice],
  );

  const handleDeclineLiveFriendRequest = useCallback(
    async (req: LiveFriendRequestPush) => {
      setBusyFriendReqId(req.fromUserId);
      await respondFriendRequest(req.fromUserId, false);
      setBusyFriendReqId(null);
      removeLocalFriendRequest(req.fromUserId);
      setFriendsRefresh((n) => n + 1);
    },
    [removeLocalFriendRequest],
  );

  const handleAchievementEvent = useCallback(
    (eventId: 'trap-master' | 'gm-slayer' | 'quick-mate' | 'bo3-comeback') => {
      if (!account) return;
      void triggerAchievementEvent(eventId).then((res) => {
        if (res.account) applyServerAccount(res.account);
        if (res.unlocked) pushAchievementToast(res.unlocked);
      });
    },
    [account, applyServerAccount, pushAchievementToast],
  );

  const handleTrapSprung = useCallback(
    (trapId: string) => {
      setTrapMastery(prev => ({ ...prev, [trapId]: (prev[trapId] ?? 0) + 1 }));
      handleAchievementEvent('trap-master');
    },
    [handleAchievementEvent],
  );

  const handleRushScore = useCallback((score: number) => {
    setPuzzleRushBest(prev => Math.max(prev, score));
  }, []);

  // Dispatch direct server challenge the moment the host's waiting room code is ready
  useEffect(() => {
    const target = pendingOutgoingTargetRef.current;
    if (!target || !room?.code || room.names.length !== 1) return;
    pendingOutgoingTargetRef.current = null;
    void sendFriendChallenge(target.id, room.code, room.options).then((res) => {
      if (res.ok) {
        const now = Date.now();
        setOutgoingInvite({
          target,
          roomCode: room.code,
          status: 'sent',
          message: 'Waiting for them to accept…',
          options: room.options,
          createdAt: res.challenge?.createdAt ?? now,
          expiresAt: res.challenge?.expiresAt ?? now + 120_000,
        });
      } else {
        setOutgoingInvite({
          target,
          roomCode: room.code,
          status: 'error',
          message: res.error ?? 'Could not send invite — share room code instead.',
          options: room.options,
        });
      }
    });
  }, [room?.code, room?.names.length, room?.options]);

  // Auto-expire outgoing invite when server TTL elapses so the waiting banner clears cleanly
  useEffect(() => {
    if (outgoingInvite?.status !== 'sent' || !outgoingInvite.expiresAt) return;
    const waitMs = Math.max(0, outgoingInvite.expiresAt - Date.now());
    const targetName = outgoingInvite.target.nickname;
    const activeCode = outgoingInvite.roomCode;
    const timer = window.setTimeout(() => {
      if (activeCode) void cancelFriendChallenge(activeCode);
      pendingOutgoingTargetRef.current = null;
      setOutgoingInvite(null);
      if (room && room.names.length === 1) {
        friend.leave();
      }
      showInviteNotice('info', `Duel invite to ${targetName} expired.`);
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [outgoingInvite, room, friend, showInviteNotice]);

  // Clear outgoing invite banner as soon as the friend joins or the waiting room closes
  useEffect(() => {
    if (online) {
      pendingOutgoingTargetRef.current = null;
      setOutgoingInvite(null);
    }
  }, [online]);

  useEffect(() => {
    if (!room && !friend.connecting && !pendingOutgoingTargetRef.current) {
      setOutgoingInvite((prev) => (prev && prev.status !== 'error' ? null : prev));
    }
  }, [room, friend.connecting]);

  useEffect(() => {
    if (!friend.problem || !pendingOutgoingTargetRef.current) return;
    pendingOutgoingTargetRef.current = null;
    setOutgoingInvite(null);
    showInviteNotice('error', friend.problem);
  }, [friend.problem, showInviteNotice]);

  // Handle instant decline push from the invited friend
  useEffect(() => {
    if (!declinedEvent) return;
    clearDeclinedEvent();
    if (
      outgoingInvite &&
      (!declinedEvent.roomCode || outgoingInvite.roomCode === declinedEvent.roomCode)
    ) {
      pendingOutgoingTargetRef.current = null;
      setOutgoingInvite(null);
      if (room && room.names.length === 1) {
        friend.leave();
      }
    }
    showInviteNotice('info', `${declinedEvent.byNickname} declined your duel invite.`);
  }, [declinedEvent, clearDeclinedEvent, outgoingInvite, room, friend, showInviteNotice]);

  const handleDirectDuelInvite = useCallback(
    (target: FriendEntry, customOptions?: Partial<MatchOptions>) => {
      if (account?.kind !== 'registered') {
        setAuthModal(account?.kind === 'guest' ? 'register' : 'login');
        return;
      }
      if (outgoingInvite?.roomCode) {
        void cancelFriendChallenge(outgoingInvite.roomCode);
      }
      const nextOpts: MatchOptions = {
        mode: 'friend',
        series: customOptions?.series ?? true,
        escalating: customOptions?.escalating ?? false,
        rated: customOptions?.rated ?? false,
        seconds: customOptions?.seconds ?? 300,
        increment: customOptions?.increment ?? 0,
        difficulty: 'Medium',
        playerColor: customOptions?.playerColor ?? 'w',
      };
      const displayName = preferences.nickname.trim() || account.nickname || 'Sam';
      pendingOutgoingTargetRef.current = target;
      setOutgoingInvite({
        target,
        roomCode: null,
        status: 'opening',
        message: 'Sending duel invite…',
        options: nextOpts,
      });
      void friend.enter(displayName, nextOpts, null);
    },
    [account, friend, outgoingInvite?.roomCode, preferences.nickname],
  );

  const handleCancelOutgoingInvite = useCallback(() => {
    const activeCode = outgoingInvite?.roomCode ?? room?.code ?? null;
    if (activeCode) {
      void cancelFriendChallenge(activeCode);
    }
    pendingOutgoingTargetRef.current = null;
    setOutgoingInvite(null);
    if (room && room.names.length === 1) {
      friend.leave();
    }
  }, [friend, outgoingInvite?.roomCode, room]);

  const handleAcceptChallenge = useCallback(
    async (ch: FriendChallenge) => {
      setBusyChallengeId(ch.id);
      const res = await respondFriendChallenge(ch.id, true);
      setBusyChallengeId(null);
      removeLocalChallenge(ch.id);
      if (!res.ok || !res.challenge) {
        showInviteNotice('error', res.error ?? 'This duel invite expired or was cancelled.');
        return;
      }
      if (outgoingInvite?.roomCode) {
        void cancelFriendChallenge(outgoingInvite.roomCode);
      }
      pendingOutgoingTargetRef.current = null;
      setOutgoingInvite(null);
      setViewedPlayerId(null);
      setPlayerBackSection(null);
      setSection(null);
      if (location.hash === '#settings' || location.hash.startsWith('#player/')) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      const displayName = preferences.nickname.trim() || account?.nickname || 'Sam';
      void friend.enter(
        displayName,
        { ...res.challenge.options, mode: 'friend' },
        res.challenge.roomCode,
      );
    },
    [
      account?.nickname,
      friend,
      outgoingInvite?.roomCode,
      preferences.nickname,
      removeLocalChallenge,
      showInviteNotice,
    ],
  );

  const handleDeclineChallenge = useCallback(
    async (ch: FriendChallenge) => {
      setBusyChallengeId(ch.id);
      await respondFriendChallenge(ch.id, false);
      setBusyChallengeId(null);
      removeLocalChallenge(ch.id);
    },
    [removeLocalChallenge],
  );
  const [leaving, setLeaving] = useState(false);
  const [puzzleInitialMode, setPuzzleInitialMode] = useState<'practice' | 'openings'>('practice');
  const forfeitWarning = !room?.options.series
    ? 'Leaving this rated game gives your opponent the win.'
    : 'Your opponent will win the entire series and you’ll take a rated loss.';
  const confirmSignOut = () => !atRisk || window.confirm(`Sign out and forfeit? ${forfeitWarning}`);

  // Hydrate HttpOnly cookie session on initial load (zero guest row created until player acts)
  useEffect(() => {
    let active = true;
    void fetchAuthSession().then((session) => {
      if (!active || owner.current) return;
      if (session?.account) {
        applyServerAccount(session.account);
        writeSessionHint(true);
        setEnteredHub(true);
      } else if (session && !session.authenticated) {
        writeSessionHint(false);
        if (!invite && !readInitialEnteredHub()) {
          setEnteredHub(false);
        }
      }
    });
    return () => { active = false; };
  }, [applyServerAccount]);

  // Refresh server account right after an online match finishes so Elo, diamonds & XP update live
  useEffect(() => {
    if (!room?.result) return;
    const timer = window.setTimeout(() => {
      void fetchAuthSession().then((session) => {
        if (session?.account) applyServerAccount(session.account);
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [room?.result, room?.matchId, applyServerAccount]);

  // Never publish a local snapshot until a read for this exact owner succeeds.
  useEffect(() => {
    if (!accountId || progressHydratedFor === accountId) return;
    return retrySync(fetchServerProgress, (srv) => {
      if (owner.current !== accountId) return;
      setProgression(prev => {
        const questProgress = { ...prev.questProgress };
        if (srv.questDateKey === getTodayKey()) {
          for (const { id } of QUEST_DEFS) {
            questProgress[id] = Math.max(questProgress[id], srv.questProgress[id] ?? 0);
          }
        }
        return {
          ...prev,
          solvedPuzzles: Array.from(new Set([...prev.solvedPuzzles, ...srv.solvedPuzzles])),
          puzzleStreak: Math.max(prev.puzzleStreak, srv.puzzleStreak),
          questProgress,
        };
      });
      setPuzzleRushBest(prev => Math.max(prev, srv.puzzleRushBest));
      setTrapMastery(prev => {
        const merged = { ...prev };
        for (const [k, v] of Object.entries(srv.trapMastery)) merged[k] = Math.max(merged[k] ?? 0, v);
        return merged;
      });
      setPreferences(prev => ({
        ...prev,
        ...(srv.boardTheme ? { boardTheme: srv.boardTheme } : {}),
        ...(srv.pieceSet ? { pieceSet: srv.pieceSet as UserPreferences['pieceSet'] } : {}),
      }));
      setEquippedOpeningId(prev => prev ?? srv.equippedOpeningId ?? null);
      setProgressHydratedFor(accountId);
    });
  }, [accountId, progressHydratedFor]);

  // Debounced cross-device progress sync to server (fires only when payload actually changes)
  useEffect(() => {
    if (!accountId || progressHydratedFor !== accountId) return;
    const payload = {
      solvedPuzzles: progression.solvedPuzzles,
      puzzleStreak: progression.puzzleStreak,
      puzzleRushBest,
      trapMastery,
      questProgress: progression.questProgress,
      questDateKey: getTodayKey(),
      boardTheme: preferences.boardTheme,
      pieceSet: preferences.pieceSet,
      equippedOpeningId,
    };
    const serialized = JSON.stringify(payload);
    if (serialized === lastSyncedProgressRef.current) return;
    return retrySync(async () => {
      const res = await saveServerProgress(payload);
      return res.ok ? res : null;
    }, (res) => {
      if (owner.current !== accountId) return;
      lastSyncedProgressRef.current = serialized;
      if (res.newlyUnlocked?.length) {
        if (res.account) applyServerAccount(res.account);
        for (const ach of res.newlyUnlocked) pushAchievementToast(ach);
      }
    }, 900);
  }, [
    accountId,
    progressHydratedFor,
    progression.solvedPuzzles,
    progression.puzzleStreak,
    progression.questProgress,
    puzzleRushBest,
    trapMastery,
    preferences.boardTheme,
    preferences.pieceSet,
    equippedOpeningId,
    applyServerAccount,
    pushAchievementToast,
  ]);

  // Sync only display name & champion avatar when an active session already exists
  useEffect(() => {
    if (!account) return;
    const cleanName = preferences.nickname.trim() || 'Sam';
    const champ = preferences.champion ?? 4;
    if (cleanName === account.nickname && champ === account.champion) return;
    const timer = window.setTimeout(() => {
      void updateServerProfile({ nickname: cleanName, champion: champ }).then((updated) => {
        if (updated) setAccount(updated);
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [account, preferences.nickname, preferences.champion]);

  useEffect(() => {
    document.documentElement.dataset.reducedFx = String(preferences.reducedFx);
    delete document.documentElement.dataset.cursor;
    delete document.documentElement.dataset.animatedCursor;
    delete document.documentElement.dataset.dialogCursorFallback;
    soundEngine.setVolume(preferences.volume ?? 0.75);
    savePreferences(preferences, accountId);
  }, [preferences, accountId]);
  useEffect(() => saveArcadeProfile(profile, accountId), [profile, accountId]);
  useEffect(() => saveProgression(progression, accountId), [progression, accountId]);
  useEffect(() => writePlayerValue(TRAP_KEY, accountId, trapMastery), [trapMastery, accountId]);
  useEffect(() => writePlayerValue(RUSH_KEY, accountId, puzzleRushBest), [puzzleRushBest, accountId]);
  useEffect(() => saveEquippedOpeningId(equippedOpeningId, accountId), [equippedOpeningId, accountId]);
  useEffect(() => {
    if (online) {
      soundEngine.playMatchFound(preferences.soundEnabled);
      setOptions(null);
      setSection(null);
      history.replaceState(null, '', location.pathname);
    }
  }, [online]);

  useEffect(() => {
    const onHash = () => {
      if (location.hash === '#settings') setSection('Settings');
      else setSection((cur) => (cur === 'Settings' ? null : cur));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openSettings = useCallback(() => {
    setSection((cur) => {
      const next = cur === 'Settings' ? null : 'Settings';
      const base = location.pathname + location.search;
      history.replaceState(null, '', next === 'Settings' ? base + '#settings' : base);
      return next;
    });
  }, []);

  const closeSettings = useCallback(() => {
    setSection((cur) => (cur === 'Settings' ? null : cur));
    if (location.hash === '#settings') {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, []);

  const openSection = useCallback((next: Section) => {
    if (location.hash === '#settings' || location.hash.startsWith('#player/')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (next === 'Puzzles') setPuzzleInitialMode('practice');
    setViewedPlayerId(null);
    setSection(next);
  }, []);

  const openPlayerProfile = useCallback((idOrUsername: string) => {
    const clean = idOrUsername.trim();
    if (!clean) return;
    setSection((cur) => {
      if (cur === 'Leaderboards' || cur === 'Profile' || cur === 'Puzzles' || cur === 'Shop') {
        setPlayerBackSection(cur);
      } else if (cur !== 'PlayerProfile') {
        setPlayerBackSection(null);
      }
      return 'PlayerProfile';
    });
    setViewedPlayerId(clean);
    history.replaceState(null, '', `${location.pathname}${location.search}#player/${encodeURIComponent(clean)}`);
  }, []);

  const closePlayerProfile = useCallback(() => {
    setViewedPlayerId(null);
    setSection(playerBackSection);
    if (location.hash.startsWith('#player/')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, [playerBackSection]);

  const handleChallengeFromProfile = useCallback(
    (target: FriendEntry, customOptions?: Partial<MatchOptions>) => {
      handleDirectDuelInvite(target, customOptions);
    },
    [handleDirectDuelInvite],
  );

  const handleSpectateFromProfile = useCallback(
    (roomCode: string) => {
      setViewedPlayerId(null);
      setPlayerBackSection(null);
      setSection(null);
      if (location.hash.startsWith('#player/')) {
        history.replaceState(null, '', location.pathname + location.search);
      }
      const displayName = preferences.nickname.trim() || account?.nickname || 'Sam';
      void friend.enter(
        displayName,
        { mode: 'friend', series: true, seconds: 300, difficulty: 'Medium', rated: false },
        roomCode,
      );
    },
    [account?.nickname, friend, preferences.nickname],
  );

  const handleEquipOpening = useCallback((id: string | null) => {
    setEquippedOpeningId(id);
  }, []);

  const handleOpenTrapPicker = useCallback(() => {
    if (location.hash === '#settings') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    setPuzzleInitialMode('openings');
    setSection('Puzzles');
  }, []);

  const update = useCallback(
    (patch: Partial<UserPreferences>) => setPreferences((p) => ({ ...p, ...patch })),
    [],
  );

  const award = useCallback(
    async (xp: number, won: boolean, draw: boolean) => {
      const bot = !online && options?.mode === 'bot';
      const reward = bot ? (won ? 50 : draw ? 30 : 20) : (won ? 85 : draw ? 45 : 30);
      setPlaying(false);
      setSection(null);
      if (!online) {
        setProfile((p) => {
          const next = applyXpReward(p, xp, won, reward);
          if (bot) return {
            ...next,
            winStreak: p.winStreak,
            botWinStreak: won ? p.botWinStreak + 1 : draw ? p.botWinStreak : 0,
          };
          return draw ? { ...next, winStreak: p.winStreak } : next;
        });
      }
      if (won) setProgression((pr) => ({ ...pr, totalWins: pr.totalWins + 1 }));
      if (bot) {
        if (won) {
          const defeatedDifficulty = options.difficulty;
          void import('./lib/botEngine').then(({ recordDefeatedBot }) => {
            recordDefeatedBot(defeatedDifficulty, account?.id ?? null);
          });
        }
        if (!account) await ensureGuestSession(preferences.nickname.trim() || undefined, preferences.champion ?? 4);
        const updated = await recordServerBotMatch(
          won ? 'win' : draw ? 'draw' : 'loss',
          options.difficulty,
        );
        if (updated) {
          applyServerAccount(updated.account);
          return updated.diamondsAwarded;
        }
      }
      return reward;
    },
    [account, applyServerAccount, online, options?.difficulty, options?.mode, preferences.champion, preferences.nickname],
  );

  const handleQuestEvent = useCallback((id: QuestId, delta = 1) => {
    setProgression((prev) => advanceQuest(prev, id, delta));
  }, []);

  const animateRewardRollup = useCallback(
    (
      rewards: { diamonds?: number; xp?: number },
      origin?: RewardOrigin,
      leveledUp = false,
      newLevel?: number,
    ) => {
      const diamonds = rewards.diamonds ?? 0;
      const xp = rewards.xp ?? 0;
      if (diamonds <= 0 && xp <= 0) return;

      setPendingDisplay((prev) => ({
        diamonds: prev.diamonds + diamonds,
        xp: prev.xp + xp,
      }));

      const started = emitRewardClaim({
        diamonds,
        xp,
        origin,
        leveledUp,
        newLevel,
        onChunk: (kind, delta) => {
          setPendingDisplay((prev) => ({
            ...prev,
            [kind]: Math.max(0, prev[kind] - delta),
          }));
        },
      });

      if (!started) {
        setPendingDisplay({ diamonds: 0, xp: 0 });
        return;
      }

      if (pendingResetTimerRef.current) window.clearTimeout(pendingResetTimerRef.current);
      pendingResetTimerRef.current = window.setTimeout(() => {
        pendingResetTimerRef.current = null;
        setPendingDisplay({ diamonds: 0, xp: 0 });
      }, 1900);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (pendingResetTimerRef.current) window.clearTimeout(pendingResetTimerRef.current);
    };
  }, []);

  const displayProfile = useMemo(() => {
    if (pendingDisplay.diamonds === 0 && pendingDisplay.xp === 0) {
      return profile;
    }
    const baseDiamonds = Math.max(0, profile.diamonds - pendingDisplay.diamonds);
    if (pendingDisplay.xp <= 0) {
      return { ...profile, diamonds: baseDiamonds };
    }
    if (profile.xp >= pendingDisplay.xp) {
      return { ...profile, diamonds: baseDiamonds, xp: profile.xp - pendingDisplay.xp };
    }
    const prevLevel = Math.max(1, profile.level - 1);
    const prevMax = Math.max(250, Math.round(250 * Math.pow(1.12, Math.max(0, prevLevel - 1))));
    return {
      ...profile,
      diamonds: baseDiamonds,
      level: prevLevel,
      xpToNext: prevMax,
      xp: Math.max(0, prevMax - (pendingDisplay.xp - profile.xp)),
    };
  }, [profile, pendingDisplay]);

  const handleClaimQuest = useCallback(
    (id: QuestId, origin?: RewardOrigin) => {
      const def = QUEST_DEFS.find((q) => q.id === id);
      if (!def) return;
      const before = profileRef.current;
      const projected = applyXpReward(before, def.xp, false, def.diamonds);
      const leveledUp = projected.level > before.level;

      setProgression((prev) => {
        if (prev.claimedQuests.includes(id)) return prev;
        if ((prev.questProgress[id] ?? 0) < def.target) return prev;
        return { ...prev, claimedQuests: [...prev.claimedQuests, id] };
      });
      setProfile((p) => {
        const rewarded = applyXpReward(p, def.xp, false, def.diamonds);
        return {
          ...rewarded,
          winStreak: p.winStreak,
        };
      });
      animateRewardRollup(
        { diamonds: def.diamonds, xp: def.xp },
        origin,
        leveledUp,
        projected.level,
      );
      if (preferences.reducedFx) {
        soundEngine.playDiamondReward(preferences.soundEnabled);
      }
      void (async () => {
        if (!account) {
          await ensureGuestSession(preferences.nickname.trim() || undefined, preferences.champion ?? 4);
        }
        const res = await claimServerQuest(id, getTodayKey());
        if (res.ok && res.account) applyServerAccount(res.account);
      })();
    },
    [
      account,
      animateRewardRollup,
      applyServerAccount,
      preferences.champion,
      preferences.nickname,
      preferences.reducedFx,
      preferences.soundEnabled,
    ],
  );

  const equipShopItem = useCallback(
    (item: ShopItem) => {
      if (item.category === 'boards') update({ boardTheme: item.value as BoardThemeId });
      else if (item.category === 'trails') update({ trailFx: item.value as TrailFxId });
      else update({ pennantFrame: item.value as PennantFrameId });
      soundEngine.playMove(preferences.soundEnabled);
    },
    [preferences.soundEnabled, update],
  );

  const buyAndEquipShopItem = useCallback(
    (item: ShopItem) => {
      const balance = profile.diamonds;
      if (balance < item.price) return;
      void (async () => {
        if (!account) {
          const guest = await ensureGuestSession(
            preferences.nickname.trim() || undefined,
            preferences.champion ?? 4,
          );
          if (guest) applyServerAccount(guest);
        }
        const res = await purchaseServerShopItem(item.id);
        if (res.ok && res.account) {
          applyServerAccount(res.account);
          equipShopItem(item);
          soundEngine.playDiamondReward(preferences.soundEnabled);
        } else if (!account) {
          // Offline fallback only when server is unreachable
          setProfile((p) => ({
            ...p,
            diamonds: Math.max(0, p.diamonds - item.price),
          }));
          setProgression((prev) =>
            prev.ownedIds.includes(item.id)
              ? prev
              : { ...prev, ownedIds: [...prev.ownedIds, item.id] },
          );
          equipShopItem(item);
          soundEngine.playDiamondReward(preferences.soundEnabled);
        }
      })();
    },
    [
      account,
      applyServerAccount,
      equipShopItem,
      preferences.champion,
      preferences.nickname,
      preferences.soundEnabled,
      profile.diamonds,
    ],
  );

  const handlePuzzleSolved = useCallback(
    (puzzleId: string, xp: number, diamonds: number) => {
      const before = profileRef.current;
      const projected = applyXpReward(before, xp, false, diamonds);
      const leveledUp = projected.level > before.level;
      const boardOrigin = getElementCenter(document.querySelector('.board-grid'));

      setProgression((prev) => {
        const already = prev.solvedPuzzles.includes(puzzleId);
        const nextBase = advanceQuest(prev, 'daily-puzzle', 1);
        return {
          ...nextBase,
          solvedPuzzles: already ? nextBase.solvedPuzzles : [...nextBase.solvedPuzzles, puzzleId],
          puzzleStreak: nextBase.puzzleStreak + 1,
        };
      });
      setProfile((p) => {
        const rewarded = applyXpReward(p, xp, false, diamonds);
        return { ...rewarded, winStreak: p.winStreak };
      });
      animateRewardRollup({ diamonds, xp }, boardOrigin, leveledUp, projected.level);
    },
    [animateRewardRollup],
  );

  const claimableQuests = useMemo(
    () =>
      QUEST_DEFS.filter(
        (q) =>
          (progression.questProgress[q.id] ?? 0) >= q.target &&
          !progression.claimedQuests.includes(q.id),
      ).length,
    [progression],
  );

  const common = { preferences, onUpdatePreferences: update };
  const toggle = () => setMuted((v) => !v);
  function launch(next: MatchOptions | null, queue?: 'normal' | 'rated') {
    setInitialQueue(queue);
    setOptions(next);
    setSeriesId((n) => n + 1);
    setRound(1);
    setWins([0, 0]);
    setLostFirstPoint(false);
    setPlaying(false);
    setSection(null);
  }
  function home() {
    friend.leave();
    history.replaceState(null, '', location.pathname);
    launch(null);
  }

  function requestHome() {
    if (atRisk || (match && !friend.spectator && (online ? !room.result : playing))) {
      setSection('Leave');
    } else home();
  }

  async function confirmLeave() {
    if (!atRisk) return home();
    setLeaving(true);
    await friend.forfeit();
    home();
    setLeaving(false);
    const session = await fetchAuthSession();
    if (session?.account) applyServerAccount(session.account);
  }

  const showingSubpage = section !== null && section !== 'Leave';
  const sidebarCollapsed = !!match && !showingSubpage;
  const activeView: 'play' | 'settings' | Section =
    section === 'Settings'
      ? 'settings'
      : section === 'PlayerProfile'
        ? playerBackSection ?? 'play'
        : section && section !== 'Leave'
          ? section
          : 'play';

  const handleSignOutToLanding = useCallback(() => {
    friend.leave();
    applyServerAccount(null);
    writeSessionHint(false);
    setOptions(null);
    setInitialQueue(undefined);
    setPlaying(false);
    setSection(null);
    setAuthModal(null);
    setEnteredHub(false);
  }, [applyServerAccount, friend]);

  const handleLandingAuthenticated = useCallback(
    (next: AccountProfile | null) => {
      if (next) applyServerAccount(next);
      writeSessionHint(true);
      setEnteredHub(true);
    },
    [applyServerAccount],
  );

  if (!enteredHub && !online) {
    return (
      <Suspense fallback={<div className="subpage-loading">Loading Chess Larpers…</div>}>
        <LandingPage
          defaultNickname={preferences.nickname}
          champion={preferences.champion ?? 4}
          reducedFx={preferences.reducedFx}
          onAuthenticated={handleLandingAuthenticated}
        />
      </Suspense>
    );
  }

  return (
    <div className="duel app-shell" data-sidebar={sidebarCollapsed ? 'rail' : 'full'}>
        <RewardClaimOverlay
          soundEnabled={preferences.soundEnabled}
          reducedFx={preferences.reducedFx}
        />
        <DuelInviteBanner
          incomingChallenges={online ? EMPTY_CHALLENGES : incomingChallenges}
          incomingFriendRequests={incomingFriendRequests}
          achievementToasts={achievementToasts}
          outgoingInvite={online ? null : outgoingInvite}
          notice={inviteNotice}
          busyChallengeId={busyChallengeId}
          busyFriendReqId={busyFriendReqId}
          onAccept={(ch) => void handleAcceptChallenge(ch)}
          onDecline={(ch) => void handleDeclineChallenge(ch)}
          onAcceptFriendRequest={(req) => void handleAcceptLiveFriendRequest(req)}
          onDeclineFriendRequest={(req) => void handleDeclineLiveFriendRequest(req)}
          onDismissAchievement={dismissAchievementToast}
          onCancelOutgoing={handleCancelOutgoingInvite}
          onDismissNotice={() => setInviteNotice(null)}
        />
        <SidebarNav
          {...common}
          profile={displayProfile}
          account={account}
          collapsed={sidebarCollapsed}
          activeView={activeView}
          claimableQuests={claimableQuests}
          onOpenAuth={(mode) => setAuthModal(mode)}
          onHome={() => {
            if (section === 'Settings') {
              closeSettings();
              return;
            }
            if (section === 'PlayerProfile') {
              setViewedPlayerId(null);
              setPlayerBackSection(null);
              setSection(null);
              if (location.hash.startsWith('#player/')) {
                history.replaceState(null, '', location.pathname + location.search);
              }
              return;
            }
            if (section && section !== 'Leave') {
              setSection(null);
              return;
            }
            requestHome();
          }}
          onSettings={openSettings}
          onSection={openSection}
        />
        <div className="app-content">
          <div className="page-slot" hidden={showingSubpage}>
            {match ? (
              <Suspense fallback={<div className="subpage-loading">Preparing chess arena…</div>}>
                <SoloArena
                  key={online ? room.code + '-' + room.matchId : seriesId + '-' + round}
                  {...common}
                  options={match}
                  friend={friend}
                  profile={profile}
                  account={account}
                  equippedOpeningId={equippedOpeningId}
                  round={online ? room.round : round}
                  wins={wins}
                  lostFirstPoint={lostFirstPoint}
                  muted={muted}
                  toggleMute={toggle}
                  paused={section !== null && !online}
                  onQuestEvent={handleQuestEvent}
                  onAward={award}
                  onPlaying={setPlaying}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                  onViewPlayer={openPlayerProfile}
                  onTrapSprung={handleTrapSprung}
                  onAchievementEvent={handleAchievementEvent}
                  onHome={atRisk ? requestHome : home}
                  onContinue={(score, complete) => {
                    if (online) friend.send('next');
                    else if (complete) launch(match);
                    else {
                      setRound((r) => r + 1);
                      if (score[0] === 0 && score[1] === 1) setLostFirstPoint(true);
                      setWins(score);
                      setPlaying(false);
                    }
                  }}
                />
              </Suspense>
            ) : (
              <Suspense fallback={<div className="subpage-loading">Loading hub…</div>}>
                <HomeHub
                  key={JSON.stringify([seriesId, accountId])}
                  {...common}
                  friend={friend}
                  onLaunch={launch}
                  profile={displayProfile}
                  account={account}
                  progression={progression}
                  equippedOpeningId={equippedOpeningId}
                  onEquipOpening={handleEquipOpening}
                  onOpenTrapPicker={handleOpenTrapPicker}
                  onClaimQuest={handleClaimQuest}
                  onOpenSection={openSection}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                  onViewPlayer={openPlayerProfile}
                  friendsRefresh={friendsRefresh}
                  onFriendsChanged={() => setFriendsRefresh((n) => n + 1)}
                  trapMastery={trapMastery}
                  onChallengeFriend={handleDirectDuelInvite}
                  onCancelOutgoingInvite={handleCancelOutgoingInvite}
                  outgoingInviteMessage={
                    outgoingInvite
                      ? outgoingInvite.status === 'sent'
                        ? `Duel invite sent to ${outgoingInvite.target.nickname}! Waiting for them to accept…`
                        : outgoingInvite.message
                      : ''
                  }
                  incomingChallengeCount={incomingChallenges.length}
                  initialCode={seriesId === 0 ? invite : ''}
                  initialQueue={initialQueue}
                />
              </Suspense>
            )}
          </div>

          {showingSubpage && (
            <Suspense key={accountId} fallback={<div className="subpage-loading">Loading arena…</div>}>
              {section === 'Settings' && (
                <SettingsPage
                  {...common}
                  inMatch={!!match}
                  inRoom={!!room}
                  profile={profile}
                  muted={muted}
                  toggle={toggle}
                  onBack={closeSettings}
                />
              )}
              {section === 'Profile' && (
                <ProfilePage
                  profile={displayProfile}
                  account={account}
                  preferences={preferences}
                  progression={progression}
                  inRoom={!!room}
                  onUpdatePreferences={update}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                  onAccountUpdated={applyServerAccount}
                  onLogout={handleSignOutToLanding}
                  confirmSignOut={confirmSignOut}
                  onPlay={(queue) => {
                    if (match || room || friend.connecting || friend.queueStatus) setSection(null);
                    else launch(null, queue);
                  }}
                  onOpenSection={openSection}
                  onOpenSettings={openSettings}
                />
              )}
              {section === 'Shop' && (
                <ShopPage
                  profile={displayProfile}
                  preferences={preferences}
                  progression={progression}
                  onBuyAndEquip={buyAndEquipShopItem}
                  onEquip={equipShopItem}
                />
              )}
              {section === 'Leaderboards' && (
                <LeaderboardsPage
                  profile={profile}
                  account={account}
                  progression={progression}
                  name={preferences.nickname}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                  onViewPlayer={openPlayerProfile}
                />
              )}
              {section === 'PlayerProfile' && viewedPlayerId && (
                <PlayerProfilePage
                  playerIdOrUsername={viewedPlayerId}
                  viewerAccount={account}
                  backLabel={
                    playerBackSection === 'Leaderboards'
                      ? 'Back to Leaderboards'
                      : playerBackSection === 'Profile'
                        ? 'Back to Profile'
                        : 'Back to Play Hub'
                  }
                  onBack={closePlayerProfile}
                  onSelectPlayer={openPlayerProfile}
                  onFriendshipChanged={() => setFriendsRefresh((n) => n + 1)}
                  onChallengeFriend={handleChallengeFromProfile}
                  onSpectate={handleSpectateFromProfile}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                />
              )}
              {section === 'Puzzles' && (
                <PuzzlePage
                  key={puzzleInitialMode}
                  accountId={accountId}
                  rushBest={puzzleRushBest}
                  preferences={preferences}
                  progression={progression}
                  onPuzzleSolved={handlePuzzleSolved}
                  onRushScore={handleRushScore}
                  trapMastery={trapMastery}
                  equippedOpeningId={equippedOpeningId}
                  onEquipOpening={handleEquipOpening}
                  initialMode={puzzleInitialMode}
                  onTryOpeningInNormalPlay={(id) => {
                    handleEquipOpening(id);
                    setSection(null);
                    const trap = getOpeningById(id);
                    launch({
                      mode: 'bot',
                      difficulty: 'Medium',
                      seconds: 300,
                      series: false,
                      escalating: false,
                      rated: false,
                      playerColor: trap?.side ?? 'w',
                    });
                  }}
                />
              )}
            </Suspense>
          )}

          {authModal && (
            <Suspense fallback={null}>
              <AuthModal
                mode={authModal}
                confirmSignOut={confirmSignOut}
                account={account}
                defaultNickname={preferences.nickname}
                champion={preferences.champion ?? 4}
                onClose={() => setAuthModal(null)}
                onAuthChange={(next) => {
                  if (next === null) handleSignOutToLanding();
                  else applyServerAccount(next);
                }}
              />
            </Suspense>
          )}

          {section === 'Leave' && (
            <Dialog title={atRisk ? (room?.options.series ? 'Forfeit this series?' : 'Forfeit this game?') : 'Leave this match?'} onClose={() => !leaving && setSection(null)}>
              <p>
                {atRisk ? forfeitWarning : online
                  ? 'Leaving closes the room for both players.'
                  : 'Your current game and series score will be lost.'}
              </p>
              <button className="primary" disabled={leaving} onClick={() => setSection(null)}>
                Keep playing
              </button>
              <button className="danger" disabled={leaving} onClick={() => void confirmLeave()}>
                {leaving ? 'Leaving…' : atRisk ? (room?.options.series ? 'Forfeit series' : 'Forfeit game') : 'Leave match'}
              </button>
            </Dialog>
          )}
        </div>
      </div>
  );
}
