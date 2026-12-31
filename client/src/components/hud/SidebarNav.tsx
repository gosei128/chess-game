import { memo } from 'react';
import { LogIn } from 'lucide-react';
import type { AccountProfile, UserPreferences } from '@arcade-chess/shared';
import playIcon from '../../assets/navigation/play.svg';
import profileIcon from '../../assets/navigation/profile.svg';
import settingsIcon from '../../assets/navigation/settings.svg';
import soundIcon from '../../assets/navigation/sound.svg';
import mutedIcon from '../../assets/navigation/muted.svg';
import type { ArcadeProfile } from '../../lib/arcadeState';
import { ChessArcadeLogo } from './ArcadeIcons';
import { RankBadge } from './RankBadge';
import { sections, type Section } from './TopNavBar';
import type { AuthModalMode } from './AuthModal';

interface SidebarNavProps {
  profile: ArcadeProfile;
  account?: AccountProfile | null;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  collapsed: boolean;
  activeView: 'play' | 'settings' | Section;
  claimableQuests?: number;
  onHome: () => void;
  onSettings: () => void;
  onSection: (section: Section) => void;
  onOpenAuth?: (mode: AuthModalMode) => void;
}

const MOBILE_TABS = [
  { id: 'play', label: 'Play', icon: playIcon },
  ...sections,
  { id: 'Profile', label: 'Profile', icon: profileIcon },
] as const;

export const SidebarNav = memo(function SidebarNav({
  profile,
  account = null,
  preferences,
  onUpdatePreferences,
  collapsed,
  activeView,
  claimableQuests = 0,
  onHome,
  onSettings,
  onSection,
  onOpenAuth,
}: SidebarNavProps) {
  const sound = preferences.soundEnabled;
  const isRegistered = account?.kind === 'registered';
  const displayName =
    (isRegistered && account?.username ? '@' + account.username : preferences.nickname.trim()) || 'Sam';
  const eloLabel = account
    ? `${account.rating}${account.provisional ? '?' : ''} Elo`
    : `LV. ${profile.level}`;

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
          title="Chess Larpers"
          aria-label="Chess Larpers home"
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
            <img src={playIcon} alt="" />
            <span className="sb-label">Play Hub</span>
            {claimableQuests > 0 && (
              <span className="sb-badge" aria-label={`${claimableQuests} quests ready to claim`}>
                {claimableQuests}
              </span>
            )}
          </button>

          {sections.map(({ id: name, icon }) => (
            <button
              type="button"
              key={name}
              className={'sb-item' + (activeView === name ? ' active' : '')}
              onClick={() => onSection(name)}
              title={name}
              aria-label={name}
              aria-current={activeView === name ? 'page' : undefined}
            >
              <img src={icon} alt="" />
              <span className="sb-label">{name}</span>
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
            <img src={settingsIcon} alt="" />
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
            <img src={sound ? soundIcon : mutedIcon} alt="" />
            <span className="sb-label">{sound ? 'Sound on' : 'Muted'}</span>
          </button>

          {onOpenAuth && !isRegistered && (
            <button
              type="button"
              className="sb-auth-btn"
              onClick={() => onOpenAuth(account?.kind === 'guest' ? 'register' : 'login')}
              title={account?.kind === 'guest' ? 'Save Guest progress & Elo' : 'Sign in or create account'}
              aria-label={account?.kind === 'guest' ? 'Save Guest progress' : 'Sign in'}
            >
              <LogIn />
              <span className="sb-label">
                {account?.kind === 'guest' ? 'Save Progress' : 'Sign In'}
              </span>
            </button>
          )}

          <button
            type="button"
            className={'sb-profile' + (activeView === 'Profile' ? ' active' : '')}
            data-reward-target="xp"
            onClick={() => onSection('Profile')}
            title={displayName + ' · ' + eloLabel + ' · Open Profile'}
            aria-label="Open player profile"
          >
            <div className="sb-profile-top">
              <span className="sb-avatar">
                <img src={`/assets/emote-${preferences.champion ?? account?.champion ?? 4}.webp`} alt="" decoding="async" />
                <RankBadge rating={account?.rating ?? profile.rating} size={20} />
              </span>
              <div className="sb-profile-meta">
                <strong>{displayName}</strong>
                <small>
                  {eloLabel} · {isRegistered ? account.tier : 'Guest'}
                </small>
              </div>
            </div>
            <progress value={profile.xp} max={profile.xpToNext} aria-label="Experience" />
          </button>
        </div>
      </aside>

      {/* Mobile bottom chunky arcade tab bar (< 880px) */}
      <nav className="mobile-tabbar" aria-label="Mobile navigation">
        {MOBILE_TABS.map(({ id, label, icon }) => (
          <button
            type="button"
            key={id}
            className={'m-tab' + (activeView === id ? ' active' : '')}
            onClick={() => (id === 'play' ? onHome() : onSection(id))}
            aria-label={label}
            aria-current={activeView === id ? 'page' : undefined}
          >
            <img src={icon} alt="" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
});
