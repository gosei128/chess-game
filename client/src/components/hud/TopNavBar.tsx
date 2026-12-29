import { Puzzle, Trophy, ShoppingBag } from 'lucide-react';
import type { UserPreferences } from '@arcade-chess/shared';
import type { ArcadeProfile } from '../../lib/arcadeState';

export const sections = [
  ['Puzzles', Puzzle],
  ['Leaderboards', Trophy],
  ['Shop', ShoppingBag],
] as const;

export type SidebarSection = (typeof sections)[number][0];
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
