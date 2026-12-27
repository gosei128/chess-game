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
import { ChessArcadeLogo } from './ArcadeIcons';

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
  onSection,
}: PreferencesProps & {
  profile: ArcadeProfile;
  onHome: () => void;
  onSettings: () => void;
  hub: boolean;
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
        <button onClick={onSettings} aria-label="Settings">
          <Settings />
        </button>
        <button className="profile" onClick={onSettings} aria-label="Profile and settings">
          <LevelBar profile={profile} />
          <img src="/assets/avatar-sam.png" alt="" />
        </button>
      </div>
    </header>
  );
}
