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
    image: '/assets/emote-1.png',
  },
  {
    id: 'shock-king',
    hotkey: 2,
    label: 'Whoa! Panicked',
    callout: '!',
    image: '/assets/emote-2.png',
  },
  {
    id: 'angry-rook',
    hotkey: 3,
    label: 'Steaming Rook',
    callout: 'GRR!',
    image: '/assets/emote-3.png',
  },
  {
    id: 'flex-pawn',
    hotkey: 4,
    label: 'Flexing Pawn',
    callout: 'STRONG!',
    image: '/assets/emote-4.png',
  },
  {
    id: 'love-queen',
    hotkey: 5,
    label: 'Well Played!',
    callout: 'GG!',
    image: '/assets/emote-5.png',
  },
  {
    id: 'smug-bishop',
    hotkey: 6,
    label: 'Calculated',
    callout: 'AHA!',
    image: '/assets/emote-6.png',
  },
];

export interface ArcadeProfile {
  level: number;
  xp: number;
  xpToNext: number;
  coins: number;
  gems: number;
  winStreak: number;
  rankTitle: string;
  rankShort: string;
}

const PROFILE_STORAGE_KEY = 'chess-arcade:profile:v1';

export const DEFAULT_ARCADE_PROFILE: ArcadeProfile = {
  level: 18,
  xp: 2450,
  xpToNext: 3000,
  coins: 1250,
  gems: 320,
  winStreak: 3,
  rankTitle: 'GOLD RANK III',
  rankShort: 'GOLD I',
};

export function loadArcadeProfile(): ArcadeProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ARCADE_PROFILE };
    const parsed = JSON.parse(raw) as Partial<ArcadeProfile>;
    return {
      level: typeof parsed.level === 'number' ? parsed.level : DEFAULT_ARCADE_PROFILE.level,
      xp: typeof parsed.xp === 'number' ? parsed.xp : DEFAULT_ARCADE_PROFILE.xp,
      xpToNext: typeof parsed.xpToNext === 'number' ? parsed.xpToNext : DEFAULT_ARCADE_PROFILE.xpToNext,
      coins: typeof parsed.coins === 'number' ? parsed.coins : DEFAULT_ARCADE_PROFILE.coins,
      gems: typeof parsed.gems === 'number' ? parsed.gems : DEFAULT_ARCADE_PROFILE.gems,
      winStreak: typeof parsed.winStreak === 'number' ? parsed.winStreak : DEFAULT_ARCADE_PROFILE.winStreak,
      rankTitle: typeof parsed.rankTitle === 'string' ? parsed.rankTitle : DEFAULT_ARCADE_PROFILE.rankTitle,
      rankShort: typeof parsed.rankShort === 'string' ? parsed.rankShort : DEFAULT_ARCADE_PROFILE.rankShort,
    };
  } catch {
    return { ...DEFAULT_ARCADE_PROFILE };
  }
}

export function saveArcadeProfile(profile: ArcadeProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function applyXpReward(
  profile: ArcadeProfile,
  earnedXp: number,
  didWin: boolean,
  coinsEarned = 50,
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
    coins: profile.coins + coinsEarned,
    winStreak: didWin ? profile.winStreak + 1 : 0,
  };
}
