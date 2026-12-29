export type ClockSide = 0 | 1;

function quantizeClockMs(ms: number): number {
  if (ms <= 0) return 0;
  if (ms < 10_000) return Math.floor(ms / 100) * 100;
  return Math.ceil(ms / 1000) * 1000;
}

/**
 * Imperative match clock store that isolates 100ms clock ticks from the main
 * SoloArena component tree. Subscribers only re-render when the visible clock
 * text actually changes (1Hz above 10s, 10Hz below 10s).
 */
export class MatchClockStore {
  private ms: [number, number];
  private snapped: [number, number];
  private listeners: [Set<() => void>, Set<() => void>] = [new Set(), new Set()];

  constructor(initialWhiteMs: number, initialBlackMs: number) {
    this.ms = [Math.max(0, initialWhiteMs), Math.max(0, initialBlackMs)];
    this.snapped = [quantizeClockMs(this.ms[0]), quantizeClockMs(this.ms[1])];
  }

  subscribe = (side: ClockSide, listener: () => void): (() => void) => {
    this.listeners[side].add(listener);
    return () => {
      this.listeners[side].delete(listener);
    };
  };

  getSnapshot = (side: ClockSide): number => {
    return this.snapped[side];
  };

  getRawMs(side: ClockSide): number {
    return this.ms[side];
  }

  private commit(side: ClockSide, nextMs: number): void {
    const clamped = Math.max(0, nextMs);
    this.ms[side] = clamped;
    const nextSnap = quantizeClockMs(clamped);
    if (nextSnap !== this.snapped[side]) {
      this.snapped[side] = nextSnap;
      for (const listener of this.listeners[side]) {
        listener();
      }
    }
  }

  setBoth(whiteMs: number, blackMs: number): void {
    this.commit(0, whiteMs);
    this.commit(1, blackMs);
  }

  addMs(side: ClockSide, deltaMs: number): void {
    this.commit(side, this.ms[side] + deltaMs);
  }

  tick(side: ClockSide, elapsedMs: number): number {
    this.commit(side, this.ms[side] - elapsedMs);
    return this.ms[side];
  }
}
