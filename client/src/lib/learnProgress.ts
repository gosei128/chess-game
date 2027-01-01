import { playerKey, type Owner } from './playerStorage';

const LEARN_PROGRESS_KEY = 'arcade-chess:learn-progress:v1';

export interface LearnProgressState {
  completedLessons: string[];
  claimedChests: string[];
  unlockAll: boolean;
}

export const DEFAULT_LEARN_PROGRESS: LearnProgressState = {
  completedLessons: [],
  claimedChests: [],
  unlockAll: false,
};

export function loadLearnProgress(owner: Owner): LearnProgressState {
  try {
    const raw = window.localStorage.getItem(playerKey(LEARN_PROGRESS_KEY, owner));
    if (!raw) return DEFAULT_LEARN_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearnProgressState>;
    return {
      completedLessons: Array.isArray(parsed.completedLessons)
        ? parsed.completedLessons.filter((x): x is string => typeof x === 'string')
        : [],
      claimedChests: Array.isArray(parsed.claimedChests)
        ? parsed.claimedChests.filter((x): x is string => typeof x === 'string')
        : [],
      unlockAll: Boolean(parsed.unlockAll),
    };
  } catch {
    return DEFAULT_LEARN_PROGRESS;
  }
}

export function saveLearnProgress(owner: Owner, state: LearnProgressState): void {
  try {
    window.localStorage.setItem(playerKey(LEARN_PROGRESS_KEY, owner), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
