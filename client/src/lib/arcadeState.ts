import { playerKey, type Owner } from './playerStorage';
import { DEFAULT_RATING } from '@arcade-chess/shared';

export interface EmoteDef {
  id: string;
  hotkey: number;
  label: string;
  callout: string;
  image: string;
}

export const ARCADE_EMOTES: EmoteDef[] = [
  {
    id: 'laugh-knight',
    hotkey: 1,
    label: 'Ha! Nice try',
    callout: 'HAHA!',
    image: '/assets/emote-1.webp',
  },
  {
    id: 'shock-king',
    hotkey: 2,
    label: 'Whoa! Panicked',
    callout: '!',
    image: '/assets/emote-2.webp',
  },
  {
    id: 'angry-rook',
    hotkey: 3,
    label: 'Steaming Rook',
    callout: 'GRR!',
    image: '/assets/emote-3.webp',
  },
  {
    id: 'flex-pawn',
    hotkey: 4,
    label: 'Flexing Pawn',
    callout: 'STRONG!',
    image: '/assets/emote-4.webp',
  },
  {
    id: 'love-queen',
    hotkey: 5,
    label: 'Well Played!',
    callout: 'GG!',
    image: '/assets/emote-5.webp',
  },
  {
    id: 'smug-bishop',
    hotkey: 6,
    label: 'Calculated',
    callout: 'AHA!',
    image: '/assets/emote-6.webp',
  },
];

export interface ArcadeProfile {
  level: number;
  xp: number;
  xpToNext: number;
  diamonds: number;
  botWinStreak: number;
  winStreak: number;
  rating: number;
}

const PROFILE_STORAGE_KEY = 'chess-arcade:profile:v1';

export const DEFAULT_ARCADE_PROFILE: ArcadeProfile = {
  level: 18,
  xp: 2450,
  xpToNext: 3000,
  diamonds: 300,
  botWinStreak: 0,
  winStreak: 0,
  rating: DEFAULT_RATING,
};

export function loadArcadeProfile(owner: Owner = null): ArcadeProfile {
  try {
    const raw = window.localStorage.getItem(playerKey(PROFILE_STORAGE_KEY, owner));
    if (!raw) return { ...DEFAULT_ARCADE_PROFILE };
    const parsed = JSON.parse(raw) as Partial<ArcadeProfile> & { coins?: number; gems?: number };
    return {
      level: typeof parsed.level === 'number' ? parsed.level : DEFAULT_ARCADE_PROFILE.level,
      xp: typeof parsed.xp === 'number' ? parsed.xp : DEFAULT_ARCADE_PROFILE.xp,
      xpToNext: typeof parsed.xpToNext === 'number' ? parsed.xpToNext : DEFAULT_ARCADE_PROFILE.xpToNext,
      diamonds: typeof parsed.diamonds === 'number' ? parsed.diamonds :
        typeof parsed.coins === 'number' || typeof parsed.gems === 'number'
          ? (Number(parsed.coins) || 0) + (Number(parsed.gems) || 0)
          : DEFAULT_ARCADE_PROFILE.diamonds,
      botWinStreak: parsed.botWinStreak ?? 0,
      winStreak: typeof parsed.winStreak === 'number' ? parsed.winStreak : DEFAULT_ARCADE_PROFILE.winStreak,
      rating: typeof parsed.rating === 'number' ? parsed.rating : DEFAULT_RATING,
    };
  } catch {
    return { ...DEFAULT_ARCADE_PROFILE };
  }
}

export function saveArcadeProfile(profile: ArcadeProfile, owner: Owner = null): void {
  try {
    window.localStorage.setItem(playerKey(PROFILE_STORAGE_KEY, owner), JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function applyXpReward(
  profile: ArcadeProfile,
  earnedXp: number,
  didWin: boolean,
  diamondsEarned = 50,
): ArcadeProfile {
  let xp = profile.xp + earnedXp;
  let level = profile.level;
  let xpToNext = profile.xpToNext;

  while (xp >= xpToNext) {
    xp -= xpToNext;
    level += 1;
    xpToNext = Math.round(xpToNext * 1.12);
  }

  return {
    ...profile,
    level,
    xp,
    xpToNext,
    diamonds: profile.diamonds + diamondsEarned,
    winStreak: didWin ? profile.winStreak + 1 : 0,
  };
}
