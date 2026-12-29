import { useCallback, useEffect, useRef, useState } from 'react';
import type { PresenceSnapshot } from '@arcade-chess/shared';
import { fetchPresence } from '../lib/socialClient';

const PRESENCE_INTERVAL_MS = 25_000;
const VISITOR_STORAGE_KEY = 'arcade-chess:visitor-id:v1';

function getVisitorId(): string {
  try {
    const existing = window.sessionStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).slice(2, 14);
    window.sessionStorage.setItem(VISITOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'tab_' + Math.random().toString(36).slice(2, 10);
  }
}

/**
 * Visibility-aware, zero-in-match-overhead presence hook.
 * Polls GET /api/presence every 25 seconds ONLY while `enabled` is true AND
 * the browser tab is visible — completely dormant during live chess matches.
 */
export function usePresence(enabled: boolean, accountKey?: string) {
  const [presence, setPresence] = useState<PresenceSnapshot | null>(null);
  const visitorIdRef = useRef<string>('');
  if (!visitorIdRef.current && typeof window !== 'undefined') {
    visitorIdRef.current = getVisitorId();
  }

  const refresh = useCallback(async () => {
    if (!visitorIdRef.current) return;
    const snap = await fetchPresence(visitorIdRef.current);
    if (snap) setPresence(snap);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let timer: number | null = null;
    let cancelled = false;

    const ping = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      void fetchPresence(visitorIdRef.current).then((snap) => {
        if (!cancelled && snap) setPresence(snap);
      });
    };

    const startLoop = () => {
      if (timer !== null) window.clearInterval(timer);
      if (document.visibilityState === 'visible') {
        ping();
        timer = window.setInterval(ping, PRESENCE_INTERVAL_MS);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startLoop();
      } else if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    startLoop();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      if (timer !== null) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, accountKey]);

  return { presence, refreshPresence: refresh };
}
