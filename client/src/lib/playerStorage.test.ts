import { afterEach, expect, it, vi } from 'vitest';
import { loadArchivedMatches, saveArchivedMatch } from './matchArchive';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences } from './preferences';
import { DEFAULT_PROGRESSION, loadProgression, saveProgression } from './progression';
import { loadDefeatedBots, recordDefeatedBot } from './botEngine';
import { loadMasteredOpenings, saveMasteredOpenings } from './openingLessons';
import { retrySync } from './retrySync';
import { changeViewer } from './queryCache';
import { fetchServerProgress, logoutAccount } from './accountClient';

afterEach(() => {
  changeViewer(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('isolates account progress and offline games while retaining accessibility settings', () => {
  const values = new Map([['chess-arcade:progression:v1', '{"solvedPuzzles":["unknown"]}']]);
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } });
  const a = 'first';
  expect(loadProgression(a).solvedPuzzles).toEqual([]);
  saveProgression({ ...DEFAULT_PROGRESSION, solvedPuzzles: ['royal'], ownedIds: ['trail-gold'] }, a);
  savePreferences({ ...DEFAULT_PREFERENCES, nickname: 'First', reducedFx: true, boardTheme: 'obsidian' }, a);
  saveArchivedMatch({
    id: 'm1', whiteName: 'First', blackName: 'Simon', playerColor: 'w',
    mode: 'bot', result: { winner: 'b', reason: 'resignation' }, moves: [], finishedAt: 1,
  }, a);
  recordDefeatedBot('Easy', a);
  saveMasteredOpenings(['opening'], a);
  for (const b of ['second', null]) {
    expect(loadProgression(b).ownedIds).not.toContain('trail-gold');
    expect(loadProgression(b).solvedPuzzles).toEqual([]);
    expect(loadPreferences(b)).toMatchObject({ nickname: 'Sam', reducedFx: true, boardTheme: 'ivory' });
    expect(loadArchivedMatches(b)).toEqual([]);
    expect(loadDefeatedBots(b)).toEqual([]);
    expect(loadMasteredOpenings(b)).toEqual([]);
  }
  expect(loadArchivedMatches(a)[0].id).toBe('m1');
  expect(loadProgression(a).solvedPuzzles).toEqual(['royal']);
  expect(loadDefeatedBots(a)).toEqual(['Easy']);
  expect(loadMasteredOpenings(a)).toEqual(['opening']);
});

it('retries failed sync with backoff, wakes on reconnect and ignores cancelled work', async () => {
  vi.useFakeTimers();
  const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  vi.stubGlobal('window', win);
  const commit = vi.fn();
  const request = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(Error('offline')).mockResolvedValue('saved');
  const cancel = retrySync(request, commit, 900);
  await vi.advanceTimersByTimeAsync(1900);
  expect(request).toHaveBeenCalledTimes(2);
  expect(commit).not.toHaveBeenCalled();
  win.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(5000);
  expect(commit).toHaveBeenCalledExactlyOnceWith('saved');
  cancel();
  const cancelOld = retrySync(async () => 'stale', commit);
  vi.advanceTimersByTime(0);
  cancelOld();
  await vi.runAllTimersAsync();
  expect(commit).toHaveBeenCalledTimes(1);
});

it('ignores progress arriving after an account switch and reports a failed logout', async () => {
  changeViewer('first');
  const fetcher = vi.fn().mockResolvedValue(new Response('{"ok":true,"progress":{"puzzleRushBest":10}}'));
  vi.stubGlobal('fetch', fetcher);
  const pending = fetchServerProgress();
  changeViewer('second');
  expect(await pending).toBeNull();
  expect(fetcher.mock.calls[0][1].headers['X-Expected-Account']).toBe('first');
  fetcher.mockRejectedValue(Error('offline'));
  expect(await logoutAccount()).toBe(false);
});
