import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import type { MatchOptions, UserPreferences } from '@arcade-chess/shared';
import { SoloArena } from './components/arena/SoloArena';
import { HomeHub } from './components/hub/HomeHub';
import { type Section } from './components/hud/TopNavBar';
import { SidebarNav } from './components/hud/SidebarNav';
import { Dialog, NavTabOverlay } from './components/hud/NavOverlays';
import { SettingsPage } from './components/settings/SettingsPage';
import { loadPreferences, savePreferences } from './lib/preferences';
import { applyXpReward, loadArcadeProfile, saveArcadeProfile } from './lib/arcadeState';
import { useFriendRoom } from './hooks/useFriendRoom';

const emptyQuests = { castleBeforeTen: false, knightForkExecuted: false };
const invite =
  new URLSearchParams(location.search)
    .get('room')
    ?.toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6) || '';

export default function App() {
  const [preferences, setPreferences] = useState(loadPreferences);
  const [profile, setProfile] = useState(loadArcadeProfile);
  const [muted, setMuted] = useState(false);
  const [section, setSection] = useState<Section | 'Settings' | 'Leave' | null>(() =>
    location.hash === '#settings' ? 'Settings' : null,
  );
  const [quests, setQuests] = useState(emptyQuests);
  const [options, setOptions] = useState<MatchOptions | null>(null);
  const [playing, setPlaying] = useState(false);
  const [round, setRound] = useState(1);
  const [seriesId, setSeriesId] = useState(0);
  const [wins, setWins] = useState<[number, number]>([0, 0]);
  const friend = useFriendRoom(preferences.champion);
  const room = friend.room;
  const online = room?.names.length === 2;
  const match = online ? room.options : options;

  useEffect(() => {
    document.documentElement.dataset.reducedFx = String(preferences.reducedFx);
    savePreferences(preferences);
  }, [preferences]);
  useEffect(() => saveArcadeProfile(profile), [profile]);
  useEffect(() => {
    if (online) {
      setOptions(null);
      setSection(null);
      history.replaceState(null, '', location.pathname);
    }
  }, [online]);
  useEffect(() => {
    if (room?.round === 1 && !room.moves.length && !room.result) setQuests(emptyQuests);
  }, [room?.round, room?.moves.length, room?.result, room?.code]);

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
  const award = useCallback((xp: number, won: boolean, draw: boolean) => {
    setProfile((p) => applyXpReward(p, xp, won, won ? 85 : draw ? 45 : 30));
    setPlaying(false);
    setSection(null);
  }, []);
  const common = { preferences, onUpdatePreferences: update };
  const toggle = () => setMuted((v) => !v);
  function launch(next: MatchOptions | null) {
    setOptions(next);
    setSeriesId((n) => n + 1);
    setRound(1);
    setWins([0, 0]);
    setPlaying(false);
    setSection(null);
    if (next) setQuests(emptyQuests);
  }
  function home() {
    friend.leave();
    history.replaceState(null, '', location.pathname);
    launch(null);
  }
  const sidebarCollapsed = !!match && section !== 'Settings';
  const activeView: 'play' | 'settings' | Section =
    section === 'Settings'
      ? 'settings'
      : section && section !== 'Leave'
        ? section
        : 'play';

  return (
    <MotionConfig reducedMotion={preferences.reducedFx ? 'always' : 'user'}>
      <div className="duel app-shell" data-sidebar={sidebarCollapsed ? 'rail' : 'full'}>
        <SidebarNav
          {...common}
          profile={profile}
          collapsed={sidebarCollapsed}
          activeView={activeView}
          onHome={() => {
            if (section === 'Settings') {
              closeSettings();
              return;
            }
            if (section && section !== 'Leave') {
              setSection(null);
              return;
            }
            if (match && (online ? !room.result : playing)) setSection('Leave');
            else home();
          }}
          onSettings={openSettings}
          onSection={openSection}
        />
        <div className="app-content">
          <div className="page-slot" hidden={section === 'Settings'}>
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
                setQuests={setQuests}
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
                quests={quests}
                onOpenSettings={openSettings}
                onOpenSection={openSection}
                initialCode={seriesId === 0 ? invite : ''}
              />
            )}
          </div>
          {section === 'Settings' ? (
            <SettingsPage
              {...common}
              inMatch={!!match}
              inRoom={!!room}
              profile={profile}
              muted={muted}
              toggle={toggle}
              onBack={closeSettings}
            />
          ) : section === 'Leave' ? (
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
          ) : (
            section && (
              <NavTabOverlay
                tab={section}
                profile={profile}
                quests={quests}
                name={preferences.nickname}
                onClose={() => setSection(null)}
              />
            )
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
