import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const SESSION_COOKIE_NAME = 'cd_sid';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const BILLING_ENABLED = process.env.BILLING_ENABLED === 'true';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

// Bounded concurrency semaphore so scrypt bursts on a 1-vCPU VM never starve live 250ms chess clocks.
const MAX_CONCURRENT_SCRYPT = 3;
let activeScrypt = 0;
const scryptQueue: Array<() => void> = [];

function runScryptSlot<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeScrypt++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeScrypt--;
          const next = scryptQueue.shift();
          if (next) next();
        });
    };
    if (activeScrypt < MAX_CONCURRENT_SCRYPT) start();
    else scryptQueue.push(start);
  });
}

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return runScryptSlot(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        scrypt(
          password,
          salt,
          SCRYPT_KEYLEN,
          { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
          (err, derived) => {
            if (err) reject(err);
            else resolve(derived);
          },
        );
      }),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

// Constant-time dummy hash for unknown accounts to prevent timing-based account enumeration.
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_HASH_HEX = '0'.repeat(SCRYPT_KEYLEN * 2);

export async function verifyPassword(password: string, storedHash: string | null): Promise<boolean> {
  if (!storedHash) {
    await scryptAsync(password, DUMMY_SALT);
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    await scryptAsync(password, DUMMY_SALT);
    return false;
  }
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!salt || expectedHex.length !== DUMMY_HASH_HEX.length) {
    await scryptAsync(password, DUMMY_SALT);
    return false;
  }
  const derived = await scryptAsync(password, salt);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getSessionTokenFromHeader(cookieHeader: string | undefined): string | null {
  const cookies = parseCookies(cookieHeader);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw || raw.length < 20 || raw.length > 128) return null;
  return raw;
}

export function isSecureRequest(req: IncomingMessage): boolean {
  if (process.env.NODE_ENV === 'production') {
    const proto = String(req.headers['x-forwarded-proto'] ?? '').toLowerCase();
    // Allow plain HTTP loopback in local tests even if NODE_ENV=production
    const host = String(req.headers.host ?? '');
    if (host.startsWith('127.0.0.1') || host.startsWith('localhost')) return proto === 'https';
    return true;
  }
  return String(req.headers['x-forwarded-proto'] ?? '').toLowerCase() === 'https';
}

export function buildSessionCookie(token: string, secure: boolean): string {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/**
 * CSRF protection for single-origin cookie-authenticated mutations.
 * Allows requests without Origin (e.g. same-origin curl/tests) only when Referer is absent or matches host;
 * blocks any cross-origin browser request.
 */
export function isOriginAllowed(req: IncomingMessage): boolean {
  const host = String(req.headers.host ?? '').toLowerCase();
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const parsed = new URL(origin);
      return parsed.host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.length > 0) {
    try {
      const parsed = new URL(referer);
      return parsed.host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return true;
}

export function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress ?? 'unknown').slice(0, 64);
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSec: number;
  retryAfterSec: number;
}

/**
 * Bounded sliding-window rate limiter with standard quota metadata (limit,
 * remaining, reset, Retry-After) and automatic stale-key eviction.
 */
export class IpRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxBuckets = 5000;

  constructor(
    readonly maxHits: number,
    readonly windowMs: number,
  ) {}

  private pruneKey(key: string, now: number): number[] | undefined {
    const hits = this.buckets.get(key);
    if (!hits) return undefined;
    const cutoff = now - this.windowMs;
    while (hits.length > 0 && hits[0] <= cutoff) hits.shift();
    if (hits.length === 0) {
      this.buckets.delete(key);
      return undefined;
    }
    return hits;
  }

  /** Inspects current quota without consuming a hit (useful for failed-login lockout checks). */
  peek(key: string, now = Date.now()): RateLimitResult {
    const hits = this.pruneKey(key, now);
    const count = hits?.length ?? 0;
    const remaining = Math.max(0, this.maxHits - count);
    const oldest = hits?.[0] ?? now;
    const resetMs = Math.max(0, oldest + this.windowMs - now);
    const resetSec = Math.max(1, Math.ceil(resetMs / 1000));
    return {
      allowed: count < this.maxHits,
      limit: this.maxHits,
      remaining,
      resetSec,
      retryAfterSec: count >= this.maxHits ? resetSec : 0,
    };
  }

  /** Consumes one hit and returns rich rate-limit header metadata. */
  consume(key: string, now = Date.now()): RateLimitResult {
    let hits = this.pruneKey(key, now);
    if (!hits) {
      if (this.buckets.size >= this.maxBuckets) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) this.buckets.delete(oldestKey);
      }
      hits = [];
      this.buckets.set(key, hits);
    }

    if (hits.length >= this.maxHits) {
      const resetMs = Math.max(0, hits[0] + this.windowMs - now);
      const resetSec = Math.max(1, Math.ceil(resetMs / 1000));
      return {
        allowed: false,
        limit: this.maxHits,
        remaining: 0,
        resetSec,
        retryAfterSec: resetSec,
      };
    }

    hits.push(now);
    const resetMs = Math.max(0, hits[0] + this.windowMs - now);
    return {
      allowed: true,
      limit: this.maxHits,
      remaining: Math.max(0, this.maxHits - hits.length),
      resetSec: Math.max(1, Math.ceil(resetMs / 1000)),
      retryAfterSec: 0,
    };
  }

  allow(key: string, now = Date.now()): boolean {
    return this.consume(key, now).allowed;
  }

  reset(key: string) {
    this.buckets.delete(key);
  }
}

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,18}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return USERNAME_RE.test(trimmed) ? trimmed : null;
}

export function validateEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length > 120 || !EMAIL_RE.test(trimmed)) return null;
  return trimmed;
}

export function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 8 || raw.length > 128) return null;
  return raw;
}

export function sanitizeDisplayName(raw: unknown, fallback = 'Guest'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned.length >= 1 ? cleaned : fallback;
}
