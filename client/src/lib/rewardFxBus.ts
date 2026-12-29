export type RewardKind = 'coins' | 'gems' | 'xp';

export interface RewardOrigin {
  x: number;
  y: number;
}

export interface RewardBurstRequest {
  coins?: number;
  gems?: number;
  xp?: number;
  origin?: RewardOrigin;
  /** Prefer HUD targets inside an open <dialog> (e.g. GameOverModal). */
  preferDialog?: boolean;
  /** Celebratory burst when XP gain crosses a level threshold. */
  leveledUp?: boolean;
  newLevel?: number;
  /** Fires as each token arrives at its target so counters/bars roll up chunk-by-chunk. */
  onChunk?: (kind: RewardKind, delta: number, done: boolean) => void;
}

type Listener = (req: RewardBurstRequest) => void;

const listeners = new Set<Listener>();

export function emitRewardClaim(req: RewardBurstRequest): boolean {
  if (listeners.size === 0) return false;
  for (const listener of listeners) {
    listener(req);
  }
  return true;
}

export function subscribeRewardClaims(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Convenience helper to capture the screen center of a clicked button or element. */
export function getElementCenter(el: Element | null | undefined): RewardOrigin | undefined {
  if (!el || typeof el.getBoundingClientRect !== 'function') return undefined;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return undefined;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
