import { performances, type KingVoice } from './kingReactions';

export interface KingSpeech {
  name: KingVoice;
  sheet: HTMLImageElement;
  elapsed: () => number;
}

const sheets = new Map<KingVoice, Promise<HTMLImageElement | null>>();
let current: KingSpeech | null = null;
let end: number | undefined;
const listeners = new Set<() => void>();

// Bound decoded image memory. The browser can still cache compressed sheets.
export function loadKingSheet(name: KingVoice) {
  const previous = sheets.get(name);
  if (previous) return previous;
  const sheet = new Image();
  sheet.src = `/king/speech/${name}.webp`;
  const pending = sheet.decode().then(() => sheet).catch(() => {
    sheets.delete(name);
    return null;
  });
  if (sheets.size >= 2) sheets.delete(sheets.keys().next().value!);
  sheets.set(name, pending);
  return pending;
}

export function setKingSpeech(next: KingSpeech | null) {
  if (current === next) return;
  window.clearTimeout(end);
  current = next;
  if (next) {
    const duration = performances[next.name][1] / 30;
    end = window.setTimeout(() => setKingSpeech(null), (duration - next.elapsed()) * 1000);
  }
  listeners.forEach(notify => notify());
}
export const getKingSpeech = () => current;
export function subscribeKingSpeech(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function speechFrame(name: KingVoice, seconds: number) {
  return Math.max(0, Math.min(performances[name][1] - 1, Math.floor(seconds * 30)));
}
