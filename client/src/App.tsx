import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'framer-motion';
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
import { type Section } from './components/hud/TopNavBar';
import { SidebarNav } from './components/hud/SidebarNav';
import { Dialog } from './components/hud/NavOverlays';
import { ArcadeCursorOverlay } from './components/hud/ArcadeCursorOverlay';
import { loadPreferences, savePreferences } from './lib/preferences';
import { applyXpReward, loadArcadeProfile, saveArcadeProfile } from './lib/arcadeState';
import { recordServerBotMatch, syncServerAccount } from './lib/accountClient';
import {
  QUEST_DEFS,
  advanceQuest,
  loadProgression,
  saveProgression,
  type QuestId,
  type ShopItem,
} from './lib/progression';
import { soundEngine } from './lib/sfx';
import { useFriendRoom } from './hooks/useFriendRoom';

const SettingsPage = lazy(() =>
  import('./components/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ShopPage = lazy(() =>
  import('./components/pages/ShopPage').then((m) => ({ default: m.ShopPage })),
);
const QuestsPage = lazy(() =>
  import('./components/pages/QuestsPage').then((m) => ({ default: m.QuestsPage })),
);
const LeaderboardsPage = lazy(() =>
  import('./components/pages/CollectionPages').then((m) => ({ default: m.LeaderboardsPage })),
);
const EmotesPage = lazy(() =>
  import('./components/pages/CollectionPages').then((m) => ({ default: m.EmotesPage })),
);
const PuzzlePage = lazy(() =>
  import('./components/pages/PuzzlePage').then((m) => ({ default: m.PuzzlePage })),
);

const invite =
  new URLSearchParams(location.search)
    .get('room')
    ?.toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || '';

export default function App() {
  const [preferences, setPreferences] = useState(loadPreferences);
  const [profile, setProfile] = useState(loadArcadeProfile);
  const [progression, setProgression] = useState(loadProgression);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const [muted, setMuted] = useState(false);
  const [section, setSection] = useState<Section | 'Settings' | 'Leave' | null>(() =>
    location.hash === '#settings' ? 'Settings' : null,
  );
  const [options, setOptions] = useState<MatchOptions | null>(null);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(1);
  const [seriesId, setSeriesId] = useState(0);
  const [wins, setWins] = useState<[number, number]>([0, 0]);
  const friend = useFriendRoom(preferences.champion, account?.id);
  const room = friend.room;
  const online = room?.names.length === 2;
  const match = online ? room.options : options;

  // Debounced server account sync for persistent Elo, coins, gems & live leaderboards
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void syncServerAccount({
        nickname: preferences.nickname.trim() || 'Sam',
        champion: preferences.champion ?? 4,
        level: profile.level,
        xp: profile.xp,
        coins: profile.coins,
        gems: profile.gems,
        wins: progression.totalWins,
        winStreak: profile.winStreak,
        ownedIds: progression.ownedIds,
      }).then((synced) => {
        if (synced) setAccount(synced);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    preferences.nickname,
    preferences.champion,
    profile.level,
    profile.xp,
    profile.coins,
    profile.gems,
    profile.winStreak,
    progression.totalWins,
    progression.ownedIds,
  ]);

  useEffect(() => {
    document.documentElement.dataset.reducedFx = String(preferences.reducedFx);
    document.documentElement.dataset.cursor = preferences.cursorStyle ?? 'arcade-glove';
    savePreferences(preferences);
  }, [preferences]);
  useEffect(() => saveArcadeProfile(profile), [profile]);
  useEffect(() => saveProgression(progression), [progression]);
  useEffect(() => {
    if (online) {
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
    setSection(next);
  }, []);

  const update = useCallback(
    (patch: Partial<UserPreferences>) => setPreferences((p) => ({ ...p, ...patch })),
    [],
  );

  const award = useCallback(
    (xp: number, won: boolean, draw: boolean) => {
      setProfile((p) => applyXpReward(p, xp, won, won ? 85 : draw ? 45 : 30));
      if (won) setProgression((pr) => ({ ...pr, totalWins: pr.totalWins + 1 }));
      if (!online && options?.mode === 'bot') {
        void recordServerBotMatch(won ? 'win' : draw ? 'draw' : 'loss', options.difficulty).then(
          (updated) => {
            if (updated) setAccount(updated);
          },
        );
      }
      setPlaying(false);
      setSection(null);
    },
    [online, options?.difficulty, options?.mode],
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
      soundEngine.playVictory(preferences.soundEnabled);
    },
    [preferences.soundEnabled],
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
      soundEngine.playVictory(preferences.soundEnabled);
    },
    [equipShopItem, preferences.soundEnabled, profile.coins, profile.gems],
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
  function launch(next: MatchOptions | null) {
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

  const showingSubpage = section !== null && section !== 'Leave';
  const sidebarCollapsed = !!match && !showingSubpage;
  const activeView: 'play' | 'settings' | Section =
    section === 'Settings'
      ? 'settings'
      : section && section !== 'Leave'
        ? section
        : 'play';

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
          collapsed={sidebarCollapsed}
          activeView={activeView}
          claimableQuests={claimableQuests}
          onHome={() => {
            if (section === 'Settings') {
              closeSettings();
              return;
            }
            if (section && section !== 'Leave') {
              setSection(null);
              return;
            }
            if (match && !friend.spectator && (online ? !room.result : playing)) setSection('Leave');
            else home();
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
                round={online ? room.round : round}
                wins={wins}
                muted={muted}
                toggleMute={toggle}
                paused={section !== null && !online}
                onQuestEvent={handleQuestEvent}
                onAward={award}
                onPlaying={setPlaying}
                onHome={home}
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
                onOpenSettings={openSettings}
                onOpenSection={openSection}
                initialCode={seriesId === 0 ? invite : ''}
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
              {section === 'Shop' && (
                <ShopPage
                  profile={profile}
                  preferences={preferences}
                  progression={progression}
                  onBuyAndEquip={buyAndEquipShopItem}
                  onEquip={equipShopItem}
                />
              )}
              {section === 'Quests' && (
                <QuestsPage
                  progression={progression}
                  onClaimQuest={handleClaimQuest}
                  onPlay={() => setSection(null)}
                />
              )}
              {section === 'Leaderboards' && (
                <LeaderboardsPage
                  profile={profile}
                  account={account}
                  progression={progression}
                  name={preferences.nickname}
                />
              )}
              {section === 'Emotes' && <EmotesPage soundEnabled={preferences.soundEnabled} />}
              {section === 'Puzzles' && (
                <PuzzlePage
                  preferences={preferences}
                  progression={progression}
                  onPuzzleSolved={handlePuzzleSolved}
                />
              )}
            </Suspense>
          )}

          {section === 'Leave' && (
            <Dialog title="Leave this match?" onClose={() => setSection(null)}>
              <p>
                {online
                  ? 'Leaving closes the room for both players.'
                  : 'Your current game and series score will be lost.'}
              </p>
              <button className="primary" onClick={() => setSection(null)}>
                Keep playing
              </button>
              <button className="danger" onClick={home}>
                Leave match
              </button>
            </Dialog>
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
