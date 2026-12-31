// Legacy unscoped data has no verifiable owner. Leave it untouched on disk.
export type Owner = string | null;

export function playerKey(key: string, owner: Owner): string {
  return owner ? `${key}:user:${encodeURIComponent(owner)}` : `${key}:offline`;
}

export function readPlayerValue<T>(key: string, owner: Owner, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(playerKey(key, owner));
    return raw ? JSON.parse(raw) ?? fallback : fallback;
  } catch {
    return fallback;
  }
}

export function writePlayerValue(key: string, owner: Owner, value: unknown) {
  try {
    window.localStorage.setItem(playerKey(key, owner), JSON.stringify(value));
  } catch {
    // The game remains usable with storage disabled.
  }
}
