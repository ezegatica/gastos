export const RATE_LIMITS = {
  invite: { max: 30, windowMs: 60_000 },
  fx: { max: 60, windowMs: 60_000 },
  mutation: { max: 120, windowMs: 60_000 },
  export: { max: 30, windowMs: 60_000 }
} as const;

type Bucket = number[];

const globalForRateLimit = globalThis as unknown as {
  __gastosRateLimitStore?: Map<string, Bucket>;
};

const store =
  globalForRateLimit.__gastosRateLimitStore ??
  (globalForRateLimit.__gastosRateLimitStore = new Map<string, Bucket>());

const MAX_KEYS = 10_000;

function pruneStore(now: number, maxWindowMs: number) {
  if (store.size < MAX_KEYS) return;
  for (const [key, timestamps] of store.entries()) {
    const alive = timestamps.filter((t) => now - t < maxWindowMs);
    if (alive.length === 0) {
      store.delete(key);
    } else {
      store.set(key, alive);
    }
  }
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: true; remaining: number } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  pruneStore(now, windowMs);

  const existing = store.get(key) ?? [];
  const active = existing.filter((t) => now - t < windowMs);

  if (active.length >= maxRequests) {
    const oldest = active[0];
    const retryAfterMs = Math.max(1000, windowMs - (now - oldest));
    store.set(key, active);
    return { allowed: false, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
  }

  active.push(now);
  store.set(key, active);
  return { allowed: true, remaining: maxRequests - active.length };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}
