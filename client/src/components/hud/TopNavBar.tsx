import type { UserPreferences } from '@arcade-chess/shared';
import learnIcon from '../../assets/navigation/learn.svg';
import puzzlesIcon from '../../assets/navigation/puzzles.svg';
import ranksIcon from '../../assets/navigation/ranks.svg';
import shopIcon from '../../assets/navigation/shop.svg';
import type { ArcadeProfile } from '../../lib/arcadeState';

export const sections = [
  { id: 'Learn', label: 'Learn', icon: learnIcon },
  { id: 'Puzzles', label: 'Puzzles', icon: puzzlesIcon },
  { id: 'Leaderboards', label: 'Ranks', icon: ranksIcon },
  { id: 'Shop', label: 'Shop', icon: shopIcon },
] as const;

export type SidebarSection = (typeof sections)[number]['id'];
export type Section = SidebarSection | 'Profile';

export interface PreferencesProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
}

export function LevelBar({ profile: p }: { profile: ArcadeProfile }) {
  return (
    <div className="level" data-reward-target="xp">
      <span>
        Level {p.level} <small>{p.xp.toLocaleString()} XP</small>
      </span>
      <progress value={p.xp} max={p.xpToNext} aria-label="Experience" />
    </div>
  );
}
