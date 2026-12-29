interface NetworkInfoLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Returns true if the user prefers reduced data usage or is on a very slow link,
 * signaling that speculative multi-MB asset preloads (Rive WASM, etc.) should wait
 * until actually needed.
 */
export function shouldSkipSpeculativePreload(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: NetworkInfoLike }).connection;
  if (!conn) return false;
  return Boolean(conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g');
}

/**
 * Schedules a non-urgent callback during browser idle time with a fallback timeout.
 * Returns a cancellation function suitable for React useEffect cleanup.
 */
export function scheduleIdleTask(task: () => void, timeoutMs = 2000): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(task, { timeout: timeoutMs });
    return () => win.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(task, Math.min(timeoutMs, 1000));
  return () => window.clearTimeout(timer);
}
