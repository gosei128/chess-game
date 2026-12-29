import { useEffect, useState } from 'react';

const storageKey = 'last-rank-promotion';

function lastPromotion() {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

// Keep this state in the arena so viewing the board and reopening results
// can't replay a promotion, even when session storage is unavailable.
export function usePromotionPlayback(id: string | undefined, reducedFx: boolean) {
  const [seen, setSeen] = useState(lastPromotion);
  const pending = id && seen !== id;
  const skip =
    reducedFx || (pending && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!pending) return;
    try {
      sessionStorage.setItem(storageKey, id);
    } catch {
      // In-memory state still covers this game.
    }
    if (skip) setSeen(id);
  }, [pending, id, skip]);

  return pending && !skip ? () => setSeen(id) : null;
}
