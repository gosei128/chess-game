import { Puzzle, Trophy, Target, Smile, ShoppingBag, User } from 'lucide-react';
import type { UserPreferences } from '@arcade-chess/shared';
import type { ArcadeProfile } from '../../lib/arcadeState';

export const sections = [
  ['Profile', User],
  ['Puzzles', Puzzle],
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
