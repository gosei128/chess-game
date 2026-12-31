import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedQuery, changeViewer, invalidateQueryCache } from './queryCache';

describe('queryCache', () => {
  beforeEach(() => {
    changeViewer(null);
    invalidateQueryCache();
  });

  it.each(['all', 'prefix', 'force', 'viewer'])('keeps newer results when a %s refresh races an old request', async (kind) => {
    const key = 'profile:one';
    const options = { ttlMs: 5000 };
    let finish!: (value: string) => void;
    const old = cachedQuery(key, () => new Promise<string>(resolve => { finish = resolve; }), options);
    if (kind === 'prefix') invalidateQueryCache('profile:');
    if (kind === 'all') invalidateQueryCache();
    if (kind === 'viewer') changeViewer('other');
    expect(await cachedQuery(key, async () => 'new', { ...options, force: kind === 'force' })).toBe('new');
    finish('old');
    await old;
    expect(await cachedQuery(key, async () => 'miss', options)).toBe('new');
  });

  it('serves cached values within TTL and deduplicates concurrent in-flight requests', async () => {
    const fetcher = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { value: 42 };
    });

    const [a, b] = await Promise.all([
      cachedQuery('lb:pvp', fetcher, { ttlMs: 5000 }),
      cachedQuery('lb:pvp', fetcher, { ttlMs: 5000 }),
    ]);

    expect(a).toEqual({ value: 42 });
    expect(b).toEqual({ value: 42 });
    expect(fetcher).toHaveBeenCalledTimes(1);

    const c = await cachedQuery('lb:pvp', fetcher, { ttlMs: 5000 });
    expect(c).toEqual({ value: 42 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('bypasses cache on force and clears matching keys on prefix invalidation', async () => {
    let seq = 0;
    const fetcher = vi.fn(async () => ++seq);

    expect(await cachedQuery('profile:alice', fetcher, { ttlMs: 60_000 })).toBe(1);
    expect(await cachedQuery('profile:alice', fetcher, { ttlMs: 60_000 })).toBe(1);
    expect(await cachedQuery('profile:alice', fetcher, { ttlMs: 60_000, force: true })).toBe(2);

    expect(await cachedQuery('replay:m1', fetcher, { ttlMs: Infinity })).toBe(3);
    invalidateQueryCache('profile:');
    expect(await cachedQuery('profile:alice', fetcher, { ttlMs: 60_000 })).toBe(4);
    expect(await cachedQuery('replay:m1', fetcher, { ttlMs: Infinity })).toBe(3);
  });
});
