// One operation per effect. A change of owner or payload cancels pending retries
// and prevents the previous response from committing into the new state.
export function retrySync<T>(
  request: () => Promise<T | null>,
  commit: (value: T) => void,
  initialDelay = 0,
) {
  let disposed = false;
  let pending = false;
  let delay = 1000;
  let timer: number;

  async function run() {
    if (disposed || pending) return;
    window.clearTimeout(timer);
    pending = true;
    const result = await request().catch(() => null);
    pending = false;
    if (disposed) return;
    if (result !== null) {
      window.removeEventListener('online', run);
      commit(result);
      return;
    }
    timer = window.setTimeout(run, delay);
    delay = Math.min(delay * 2, 30000);
  }

  timer = window.setTimeout(run, initialDelay);
  window.addEventListener('online', run);
  return () => {
    disposed = true;
    window.clearTimeout(timer);
    window.removeEventListener('online', run);
  };
}
