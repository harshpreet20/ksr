/**
 * Simple in-memory sliding-window rate limiter keyed by client IP.
 *
 * MVP caveat: on serverless hosts (like Vercel), memory resets on cold starts
 * and isn't shared across parallel instances. For production traffic, swap the
 * backing store for Upstash Redis (free tier) or Vercel KV.
 */

interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const requestLog = new Map<string, number[]>();
const MAX_TRACKED_KEYS = 5_000;

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

function pruneOldEntries(now: number, windowMs: number) {
  if (requestLog.size <= MAX_TRACKED_KEYS) return;

  for (const [key, timestamps] of requestLog.entries()) {
    const recent = timestamps.filter((ts) => now - ts < windowMs);
    if (recent.length === 0) {
      requestLog.delete(key);
    } else {
      requestLog.set(key, recent);
    }
  }
}

export function checkRateLimit(
  key: string,
  config: RateLimitConfig = { maxRequests: 10, windowMs: 10 * 60 * 1000 }
): RateLimitResult {
  const now = Date.now();
  pruneOldEntries(now, config.windowMs);

  const existing = requestLog.get(key) ?? [];
  const activeTimestamps = existing.filter((ts) => now - ts < config.windowMs);

  if (activeTimestamps.length >= config.maxRequests) {
    const oldestInWindow = activeTimestamps[0];
    const retryAfterMs = Math.max(0, config.windowMs - (now - oldestInWindow));
    requestLog.set(key, activeTimestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }

  activeTimestamps.push(now);
  requestLog.set(key, activeTimestamps);

  return {
    allowed: true,
    remaining: Math.max(0, config.maxRequests - activeTimestamps.length),
    retryAfterSeconds: 0,
  };
}
