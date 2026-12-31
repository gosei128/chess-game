interface CacheRecord<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 200;
const store = new Map<string, CacheRecord<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
let viewer: string | null = null;
let revision = 0;

export function changeViewer(id: string | null) {
  if (viewer === id) return;
  viewer = id;
  revision++;
  invalidateQueryCache();
}

export function currentViewer() {
  return { id: viewer, revision };
}

export interface CachedQueryOptions {
  /** Time-to-live in ms. Use `Infinity` for immutable data (e.g. finished match replays). */
  ttlMs: number;
  /** Bypass cache and force a fresh network fetch. */
  force?: boolean;
}

/**
 * Bounded client-side query cache with:
 * - In-flight request deduplication (concurrent callers share one network request)
 * - LRU eviction capped at 200 entries
 * - Prefix & full invalidation hooks for mutations and account switches
 */
export async function cachedQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CachedQueryOptions,
): Promise<T> {
  key = `${key}:viewer:${viewer ?? 'anonymous'}`;
  const now = Date.now();
  if (!options.force) {
    const existing = store.get(key);
    if (existing && existing.expiresAt > now) {
      // Refresh LRU position
      store.delete(key);
      store.set(key, existing);
      return existing.value as T;
    }
    const pending = inFlight.get(key);
    if (pending) {
      return pending as Promise<T>;
    }
  }

  const req = fetcher()
    .then((result) => {
      if (inFlight.get(key) === req && result !== null && result !== undefined) {
        if (store.has(key)) {
          store.delete(key);
        } else if (store.size >= MAX_CACHE_ENTRIES) {
          const oldest = store.keys().next().value;
          if (oldest !== undefined) store.delete(oldest);
        }
        store.set(key, {
          value: result,
          expiresAt: Number.isFinite(options.ttlMs) ? Date.now() + options.ttlMs : Infinity,
        });
      }
      return result;
    })
    .finally(() => {
      if (inFlight.get(key) === req) inFlight.delete(key);
    });

  inFlight.set(key, req);
  return req;
}

export function invalidateQueryCache(prefix?: string): void {
  if (!prefix) {
    store.clear();
    inFlight.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix)) inFlight.delete(key);
  }
}
