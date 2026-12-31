import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOpenRatedSeries } from '@arcade-chess/shared';
import type {
  AccountProfile,
  BoardThemeId,
  FriendEntry,
  MatchOptions,
  PennantFrameId,
  TrailFxId,
  UserPreferences,
} from '@arcade-chess/shared';
import { type Section } from './components/hud/TopNavBar';
import { SidebarNav } from './components/hud/SidebarNav';
import type { AuthModalMode } from './components/hud/AuthModal';
import { Dialog } from './components/hud/NavOverlays';
import { RewardClaimOverlay } from './components/hud/RewardClaimOverlay';
import { emitRewardClaim, getElementCenter, type RewardOrigin } from './lib/rewardFxBus';
import { loadPreferences, savePreferences } from './lib/preferences';
import { applyXpReward, loadArcadeProfile, saveArcadeProfile } from './lib/arcadeState';
import {
  claimServerQuest,
  ensureGuestSession,
  fetchAuthSession,
  purchaseServerShopItem,
  recordServerBotMatch,
  updateServerProfile,
} from './lib/accountClient';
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

const SESSION_HINT_KEY = 'arcade-chess:has-session:v1';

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
  const [pendingDisplay, setPendingDisplay] = useState({ coins: 0, gems: 0, xp: 0 });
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
  const [pendingChallengeFriend, setPendingChallengeFriend] = useState<FriendEntry | null>(null);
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
  const [wins, setWins] = useState<[number, number]>([0, 0]);

  const applyServerAccount = useCallback((next: AccountProfile | null) => {
    setAccount(next);
    if (!next) return;
    setProfile((prev) => ({
      ...prev,
      level: next.level,
      xp: next.xp,
      xpToNext: Math.max(250, Math.round(250 * Math.pow(1.12, Math.max(0, next.level - 1)))),
      coins: next.coins,
      gems: next.gems,
      winStreak: next.winStreak,
      rating: next.rating,
    }));
    setProgression((prev) => ({
      ...prev,
      ownedIds: Array.from(new Set([...prev.ownedIds, ...next.ownedIds])),
      totalWins: Math.max(prev.totalWins, next.wins),
    }));
    if (next.kind === 'registered') {
      setPreferences((prev) =>
        prev.nickname === next.nickname && prev.champion === next.champion
          ? prev
          : { ...prev, nickname: next.nickname, champion: next.champion },
      );
    }
  }, []);

  const friend = useFriendRoom(preferences.champion, applyServerAccount);
  const room = friend.room;
  const online = room?.names.length === 2;
  const match = online ? room.options : options;
  const atRisk = !!room && !friend.spectator && isOpenRatedSeries(room);
  const [leaving, setLeaving] = useState(false);
  const [equippedOpeningId, setEquippedOpeningId] = useState<string | null>(loadEquippedOpeningId);
  const [puzzleInitialMode, setPuzzleInitialMode] = useState<'practice' | 'openings'>('practice');
  const forfeitWarning = 'Your opponent will win the entire series and you’ll take a rated loss.';
  const confirmSignOut = () => !atRisk || window.confirm(`Sign out and forfeit? ${forfeitWarning}`);

  // Hydrate HttpOnly cookie session on initial load (zero guest row created until player acts)
  useEffect(() => {
    void fetchAuthSession().then((session) => {
      if (session?.account) {
        applyServerAccount(session.account);
        writeSessionHint(true);
        setEnteredHub(true);
      } else if (session && !session.authenticated) {
        writeSessionHint(false);
        if (!invite && !window.sessionStorage.getItem('arcade-chess:room-session:v1')) {
          setEnteredHub(false);
        }
      }
    });
  }, [applyServerAccount]);

  // Refresh server account right after an online match finishes so Elo, coins & XP update live
  useEffect(() => {
    if (!room?.result) return;
    const timer = window.setTimeout(() => {
      void fetchAuthSession().then((session) => {
        if (session?.account) applyServerAccount(session.account);
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [room?.result, room?.matchId, applyServerAccount]);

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
    savePreferences(preferences);
  }, [preferences]);
  useEffect(() => saveArcadeProfile(profile), [profile]);
  useEffect(() => saveProgression(progression), [progression]);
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

  const handleChallengeFromProfile = useCallback((target: FriendEntry) => {
    setViewedPlayerId(null);
    setPlayerBackSection(null);
    setSection(null);
    if (location.hash.startsWith('#player/')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    setPendingChallengeFriend(target);
  }, []);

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
    saveEquippedOpeningId(id);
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
    (xp: number, won: boolean, draw: boolean) => {
      if (!online) {
        setProfile((p) => applyXpReward(p, xp, won, won ? 85 : draw ? 45 : 30));
      }
      if (won) setProgression((pr) => ({ ...pr, totalWins: pr.totalWins + 1 }));
      if (!online && options?.mode === 'bot') {
        if (won) {
          const defeatedDifficulty = options.difficulty;
          void import('./lib/botEngine').then(({ recordDefeatedBot }) => {
            recordDefeatedBot(defeatedDifficulty);
          });
        }
        void (async () => {
          const ensured = account ?? (await ensureGuestSession(preferences.nickname.trim() || undefined, preferences.champion ?? 4));
          if (ensured && !account) applyServerAccount(ensured);
          const updated = await recordServerBotMatch(
            won ? 'win' : draw ? 'draw' : 'loss',
            options.difficulty,
          );
          if (updated?.account) applyServerAccount(updated.account);
        })();
      }
      setPlaying(false);
      setSection(null);
    },
    [account, applyServerAccount, online, options?.difficulty, options?.mode, preferences.champion, preferences.nickname],
  );

  const handleQuestEvent = useCallback((id: QuestId, delta = 1) => {
    setProgression((prev) => advanceQuest(prev, id, delta));
  }, []);

  const animateRewardRollup = useCallback(
    (
      rewards: { coins?: number; gems?: number; xp?: number },
      origin?: RewardOrigin,
      leveledUp = false,
      newLevel?: number,
    ) => {
      const coins = rewards.coins ?? 0;
      const gems = rewards.gems ?? 0;
      const xp = rewards.xp ?? 0;
      if (coins <= 0 && gems <= 0 && xp <= 0) return;

      setPendingDisplay((prev) => ({
        coins: prev.coins + coins,
        gems: prev.gems + gems,
        xp: prev.xp + xp,
      }));

      const started = emitRewardClaim({
        coins,
        gems,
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
        setPendingDisplay({ coins: 0, gems: 0, xp: 0 });
        return;
      }

      if (pendingResetTimerRef.current) window.clearTimeout(pendingResetTimerRef.current);
      pendingResetTimerRef.current = window.setTimeout(() => {
        pendingResetTimerRef.current = null;
        setPendingDisplay({ coins: 0, gems: 0, xp: 0 });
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
    if (pendingDisplay.coins === 0 && pendingDisplay.gems === 0 && pendingDisplay.xp === 0) {
      return profile;
    }
    const baseCoins = Math.max(0, profile.coins - pendingDisplay.coins);
    const baseGems = Math.max(0, profile.gems - pendingDisplay.gems);
    if (pendingDisplay.xp <= 0) {
      return { ...profile, coins: baseCoins, gems: baseGems };
    }
    if (profile.xp >= pendingDisplay.xp) {
      return { ...profile, coins: baseCoins, gems: baseGems, xp: profile.xp - pendingDisplay.xp };
    }
    const prevLevel = Math.max(1, profile.level - 1);
    const prevMax = Math.max(250, Math.round(250 * Math.pow(1.12, Math.max(0, prevLevel - 1))));
    return {
      ...profile,
      coins: baseCoins,
      gems: baseGems,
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
      const projected = applyXpReward(before, def.xp, false, def.coins);
      const leveledUp = projected.level > before.level;

      setProgression((prev) => {
        if (prev.claimedQuests.includes(id)) return prev;
        if ((prev.questProgress[id] ?? 0) < def.target) return prev;
        return { ...prev, claimedQuests: [...prev.claimedQuests, id] };
      });
      setProfile((p) => {
        const rewarded = applyXpReward(p, def.xp, false, def.coins);
        return {
          ...rewarded,
          winStreak: p.winStreak,
          gems: rewarded.gems + (def.gems ?? 0),
        };
      });
      animateRewardRollup(
        { coins: def.coins, gems: def.gems ?? 0, xp: def.xp },
        origin,
        leveledUp,
        projected.level,
      );
      if (preferences.reducedFx) {
        soundEngine.playCoinReward(preferences.soundEnabled);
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
      const balance = item.currency === 'coins' ? profile.coins : profile.gems;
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
          soundEngine.playCoinReward(preferences.soundEnabled);
        } else if (!account) {
          // Offline fallback only when server is unreachable
          setProfile((p) => ({
            ...p,
            coins: item.currency === 'coins' ? Math.max(0, p.coins - item.price) : p.coins,
            gems: item.currency === 'gems' ? Math.max(0, p.gems - item.price) : p.gems,
          }));
          setProgression((prev) =>
            prev.ownedIds.includes(item.id)
              ? prev
              : { ...prev, ownedIds: [...prev.ownedIds, item.id] },
          );
          equipShopItem(item);
          soundEngine.playCoinReward(preferences.soundEnabled);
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
      profile.coins,
      profile.gems,
    ],
  );

  const handlePuzzleSolved = useCallback(
    (puzzleId: string, xp: number, coins: number) => {
      const before = profileRef.current;
      const projected = applyXpReward(before, xp, false, coins);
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
        const rewarded = applyXpReward(p, xp, false, coins);
        return { ...rewarded, winStreak: p.winStreak };
      });
      animateRewardRollup({ coins, xp }, boardOrigin, leveledUp, projected.level);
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
    await friend.forfeitSeries();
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
                  muted={muted}
                  toggleMute={toggle}
                  paused={section !== null && !online}
                  onQuestEvent={handleQuestEvent}
                  onAward={award}
                  onPlaying={setPlaying}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                  onHome={atRisk ? requestHome : home}
                  onContinue={(score, complete) => {
                    if (online) friend.send('next');
                    else if (complete) launch(match);
                    else {
                      setRound((r) => r + 1);
                      setWins(score);
                      setPlaying(false);
                    }
                  }}
                />
              </Suspense>
            ) : (
              <Suspense fallback={<div className="subpage-loading">Loading hub…</div>}>
                <HomeHub
                  key={seriesId}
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
                  onOpenSettings={openSettings}
                  onOpenSection={openSection}
                  onOpenAuth={(mode) => setAuthModal(mode)}
                  onViewPlayer={openPlayerProfile}
                  friendsRefresh={friendsRefresh}
                  onFriendsChanged={() => setFriendsRefresh((n) => n + 1)}
                  pendingChallengeFriend={pendingChallengeFriend}
                  onConsumeChallengeFriend={() => setPendingChallengeFriend(null)}
                  initialCode={seriesId === 0 ? invite : ''}
                  initialQueue={initialQueue}
                />
              </Suspense>
            )}
          </div>

          {showingSubpage && (
            <Suspense fallback={<div className="subpage-loading">Loading arena…</div>}>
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
                  preferences={preferences}
                  progression={progression}
                  onPuzzleSolved={handlePuzzleSolved}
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
            <Dialog title={atRisk ? 'Forfeit this series?' : 'Leave this match?'} onClose={() => !leaving && setSection(null)}>
              <p>
                {atRisk ? forfeitWarning : online
                  ? 'Leaving closes the room for both players.'
                  : 'Your current game and series score will be lost.'}
              </p>
              <button className="primary" disabled={leaving} onClick={() => setSection(null)}>
                Keep playing
              </button>
              <button className="danger" disabled={leaving} onClick={() => void confirmLeave()}>
                {leaving ? 'Leaving…' : atRisk ? 'Forfeit series' : 'Leave match'}
              </button>
            </Dialog>
          )}
        </div>
      </div>
  );
}
