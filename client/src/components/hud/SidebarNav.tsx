import {
  Puzzle,
  Settings,
  Swords,
  Volume2,
  VolumeX,
  Target,
  ShoppingBag,
} from 'lucide-react';
import type { UserPreferences } from '@arcade-chess/shared';
import type { ArcadeProfile } from '../../lib/arcadeState';
import { ChessArcadeLogo } from './ArcadeIcons';
import { sections, type Section } from './TopNavBar';

interface SidebarNavProps {
  profile: ArcadeProfile;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  collapsed: boolean;
  activeView: 'play' | 'settings' | Section;
  claimableQuests?: number;
  onHome: () => void;
  onSettings: () => void;
  onSection: (section: Section) => void;
}

const MOBILE_TABS: ReadonlyArray<{
  id: 'play' | 'settings' | Section;
  label: string;
  Icon: typeof Swords;
}> = [
  { id: 'play', label: 'Play', Icon: Swords },
  { id: 'Puzzles', label: 'Puzzles', Icon: Puzzle },
  { id: 'Quests', label: 'Quests', Icon: Target },
  { id: 'Shop', label: 'Shop', Icon: ShoppingBag },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export function SidebarNav({
  profile,
  preferences,
  onUpdatePreferences,
  collapsed,
  activeView,
  claimableQuests = 0,
  onHome,
  onSettings,
  onSection,
}: SidebarNavProps) {
  const sound = preferences.soundEnabled;
  const displayName = preferences.nickname.trim() || 'Sam';

  function handleMobileTab(id: 'play' | 'settings' | Section) {
    if (id === 'play') onHome();
    else if (id === 'settings') onSettings();
    else onSection(id);
  }

  return (
    <>
      <aside
        className={'sidebar' + (collapsed ? ' collapsed' : '')}
        aria-label="Primary navigation"
      >
        <button
          type="button"
          className="sb-brand"
          onClick={onHome}
          title="Chess Arcade"
          aria-label="Chess Arcade home"
        >
          <ChessArcadeLogo />
        </button>

        <nav className="sb-nav" aria-label="Main sections">
          <button
            type="button"
            className={'sb-item' + (activeView === 'play' ? ' active' : '')}
            onClick={onHome}
            title="Play Hub"
            aria-label="Play Hub"
            aria-current={activeView === 'play' ? 'page' : undefined}
          >
            <Swords />
            <span className="sb-label">Play Hub</span>
          </button>

          {sections.map(([name, Icon]) => (
            <button
              type="button"
              key={name}
              className={'sb-item' + (activeView === name ? ' active' : '')}
              onClick={() => onSection(name)}
              title={name}
              aria-label={name}
              aria-current={activeView === name ? 'page' : undefined}
            >
              <Icon />
              <span className="sb-label">{name}</span>
              {name === 'Quests' && claimableQuests > 0 && (
                <span className="sb-badge" aria-label={`${claimableQuests} claimable`}>
                  {claimableQuests}
                </span>
              )}
            </button>
          ))}

          <button
            type="button"
            className={'sb-item' + (activeView === 'settings' ? ' active' : '')}
            onClick={onSettings}
            title="Settings"
            aria-label="Settings"
            aria-current={activeView === 'settings' ? 'page' : undefined}
          >
            <Settings />
            <span className="sb-label">Settings</span>
          </button>
        </nav>

        <div className="sb-bottom">
          <button
            type="button"
            className="sb-sound"
            onClick={() => onUpdatePreferences({ soundEnabled: !sound })}
            title={sound ? 'Mute sound' : 'Enable sound'}
            aria-label={sound ? 'Mute sound' : 'Enable sound'}
          >
            {sound ? <Volume2 /> : <VolumeX />}
            <span className="sb-label">{sound ? 'Sound on' : 'Muted'}</span>
          </button>

          <button
            type="button"
            className={'sb-profile' + (activeView === 'settings' ? ' active' : '')}
            onClick={onSettings}
            title={displayName + ' · Profile & settings'}
            aria-label="Profile and settings"
          >
            <div className="sb-profile-top">
              <img src="/assets/avatar-sam.png" alt="" />
              <div className="sb-profile-meta">
                <strong>{displayName}</strong>
                <small>
                  LV. {profile.level} · {profile.rankShort}
                </small>
              </div>
            </div>
            <progress value={profile.xp} max={profile.xpToNext} aria-label="Experience" />
          </button>
        </div>
      </aside>

      {/* Mobile bottom chunky arcade tab bar (< 880px) */}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {MOBILE_TABS.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            className={'m-tab' + (activeView === id ? ' active' : '')}
            onClick={() => handleMobileTab(id)}
            aria-label={label}
            aria-current={activeView === id ? 'page' : undefined}
          >
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
