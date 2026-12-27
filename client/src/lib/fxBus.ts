import type { FxEvent } from '@arcade-chess/shared';

type FxListener = (event: FxEvent) => void;

class FxEventBus {
  private listeners = new Set<FxListener>();

  subscribe(listener: FxListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: FxEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

export const fxBus = new FxEventBus();
