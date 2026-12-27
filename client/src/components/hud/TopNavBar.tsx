import {
  House,
  Settings,
  Volume2,
  VolumeX,
  Trophy,
  Target,
  Smile,
  ShoppingBag,
} from 'lucide-react';
import type { UserPreferences } from '@arcade-chess/shared';
import type { ArcadeProfile } from '../../lib/arcadeState';
import {
  BlueGemIcon,
  ChessArcadeLogo,
  GoldCoinIcon,
  WinStreakFlameIcon,
} from './ArcadeIcons';

export const sections = [
  ['Quests', Target],
  ['Leaderboards', Trophy],
  ['Emotes', Smile],
  ['Shop', ShoppingBag],
] as const;
export type Section = (typeof sections)[number][0];
export interface PreferencesProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
}

export function LevelBar({ profile: p }: { profile: ArcadeProfile }) {
  return (
    <div className="level">
      <span>
        Level {p.level} <small>{p.xp.toLocaleString()} XP</small>
      </span>
      <progress value={p.xp} max={p.xpToNext} aria-label="Experience" />
    </div>
  );
}

export function TopNavBar({
  profile,
  preferences,
  onUpdatePreferences,
  onHome,
  onSettings,
  hub,
  settingsOpen = false,
  onSection,
}: PreferencesProps & {
  profile: ArcadeProfile;
  onHome: () => void;
  onSettings: () => void;
  hub: boolean;
  settingsOpen?: boolean;
  onSection: (section: Section) => void;
}) {
  const sound = preferences.soundEnabled;
  return (
    <header className="mast">
      <button className="brand" onClick={onHome} aria-label="Chess Arcade home">
        <ChessArcadeLogo />
      </button>
      {hub && (
        <nav>
          {sections.map(([name, Icon]) => (
            <button key={name} onClick={() => onSection(name)}>
              <Icon />
              {name}
            </button>
          ))}
        </nav>
      )}
      <div className="tools">
        <div className="hud-pills" aria-label="Player balances">
          <button
            type="button"
            className="hud-pill streak"
            onClick={onSettings}
            title="Win streak"
            aria-label={'Win streak ' + profile.winStreak}
          >
            <WinStreakFlameIcon />
            <span>{profile.winStreak}</span>
          </button>
          <button
            type="button"
            className="hud-pill coins"
            onClick={onSettings}
            title="Coins"
            aria-label={profile.coins + ' coins'}
          >
            <GoldCoinIcon />
            <span>{profile.coins.toLocaleString()}</span>
          </button>
          <button
            type="button"
            className="hud-pill gems"
            onClick={onSettings}
            title="Gems"
            aria-label={profile.gems + ' gems'}
          >
            <BlueGemIcon />
            <span>{profile.gems.toLocaleString()}</span>
          </button>
        </div>
        {!hub && (
          <button onClick={onHome} className="home-link" aria-label="Play hub">
            <House />
            <span>Play hub</span>
          </button>
        )}
        <button
          className="sound"
          onClick={() => onUpdatePreferences({ soundEnabled: !sound })}
          aria-label={sound ? 'Mute sound' : 'Enable sound'}
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          className={settingsOpen ? 'active-nav' : undefined}
          onClick={onSettings}
          aria-label="Settings"
          aria-current={settingsOpen ? 'page' : undefined}
        >
          <Settings />
        </button>
        <button
          className={'profile' + (settingsOpen ? ' active-nav' : '')}
          onClick={onSettings}
          aria-label="Profile and settings"
          aria-current={settingsOpen ? 'page' : undefined}
        >
          <LevelBar profile={profile} />
          <img src="/assets/avatar-sam.png" alt="" />
        </button>
      </div>
    </header>
  );
}
