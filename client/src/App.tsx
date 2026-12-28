import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { isOpenRatedSeries } from '@arcade-chess/shared';
import type {
  AccountProfile,
  BoardThemeId,
  MatchOptions,
  PennantFrameId,
  TrailFxId,
  UserPreferences,
} from '@arcade-chess/shared';
import { SoloArena } from './components/arena/SoloArena';
import { HomeHub } from './components/hub/HomeHub';
import { LandingPage } from './components/hub/LandingPage';
import { type Section } from './components/hud/TopNavBar';
import { SidebarNav } from './components/hud/SidebarNav';
import { AuthModal, type AuthModalMode } from './components/hud/AuthModal';
import { Dialog } from './components/hud/NavOverlays';
import { ArcadeCursorOverlay } from './components/hud/ArcadeCursorOverlay';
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
  const [progression, setProgression] = useState(loadProgression);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [enteredHub, setEnteredHub] = useState<boolean>(readInitialEnteredHub);
  const [authModal, setAuthModal] = useState<AuthModalMode | null>(null);
  const [muted, setMuted] = useState(false);
  const [section, setSection] = useState<Section | 'Settings' | 'Leave' | null>(() =>
    location.hash === '#settings' ? 'Settings' : null,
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
    document.documentElement.dataset.cursor = preferences.cursorStyle ?? 'arcade-glove';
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
    if (location.hash === '#settings') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (next === 'Puzzles') setPuzzleInitialMode('practice');
    setSection(next);
  }, []);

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

  const handleClaimQuest = useCallback(
    (id: QuestId) => {
      const def = QUEST_DEFS.find((q) => q.id === id);
      if (!def) return;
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
      soundEngine.playCoinReward(preferences.soundEnabled);
      void (async () => {
        if (!account) {
          await ensureGuestSession(preferences.nickname.trim() || undefined, preferences.champion ?? 4);
        }
        const res = await claimServerQuest(id, getTodayKey());
        if (res.ok && res.account) applyServerAccount(res.account);
      })();
    },
    [account, applyServerAccount, preferences.champion, preferences.nickname, preferences.soundEnabled],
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

  const handlePuzzleSolved = useCallback((puzzleId: string, xp: number, coins: number) => {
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
  }, []);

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
      <MotionConfig reducedMotion={preferences.reducedFx ? 'always' : 'user'}>
        <ArcadeCursorOverlay
          style={preferences.cursorStyle ?? 'arcade-glove'}
          reducedFx={preferences.reducedFx}
        />
        <LandingPage
          defaultNickname={preferences.nickname}
          champion={preferences.champion ?? 4}
          reducedFx={preferences.reducedFx}
          onAuthenticated={handleLandingAuthenticated}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion={preferences.reducedFx ? 'always' : 'user'}>
      <ArcadeCursorOverlay
        style={preferences.cursorStyle ?? 'arcade-glove'}
        reducedFx={preferences.reducedFx}
      />
      <div className="duel app-shell" data-sidebar={sidebarCollapsed ? 'rail' : 'full'}>
        <SidebarNav
          {...common}
          profile={profile}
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
            ) : (
              <HomeHub
                key={seriesId}
                {...common}
                friend={friend}
                onLaunch={launch}
                profile={profile}
                account={account}
                progression={progression}
                equippedOpeningId={equippedOpeningId}
                onEquipOpening={handleEquipOpening}
                onOpenTrapPicker={handleOpenTrapPicker}
                onClaimQuest={handleClaimQuest}
                onOpenSettings={openSettings}
                onOpenSection={openSection}
                onOpenAuth={(mode) => setAuthModal(mode)}
                initialCode={seriesId === 0 ? invite : ''}
                initialQueue={initialQueue}
              />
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
                  profile={profile}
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
                  profile={profile}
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
    </MotionConfig>
  );
}
