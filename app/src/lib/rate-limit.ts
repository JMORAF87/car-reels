import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

type RateLimitResult = {
  success: boolean;
  remaining: number;
  resetAt: number;
};

const hasUpstash =
  !!process.env.UPSTASH_REDIS_REST_URL &&
  !!process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = hasUpstash ? Redis.fromEnv() : null;

const memoryStore = new Map<string, { count: number; resetAt: number }>();

function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const current = memoryStore.get(key);

  if (!current || now > current.resetAt) {
    const resetAt = now + windowMs;
    memoryStore.set(key, { count: 1, resetAt });
    return { success: true, remaining: limit - 1, resetAt };
  }

  if (current.count >= limit) {
    return {
      success: false,
      remaining: 0,
      resetAt: current.resetAt,
    };
  }

  current.count += 1;
  memoryStore.set(key, current);

  return {
    success: true,
    remaining: limit - current.count,
    resetAt: current.resetAt,
  };
}

const limiterCache = new Map<string, Ratelimit>();

function getLimiter(limit: number, windowMs: number) {
  const key = `${limit}:${windowMs}`;
  const existing = limiterCache.get(key);
  if (existing) return existing;

  if (!redis) return null;

  const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
    analytics: true,
    prefix: 'car-reels:ratelimit',
  });

  limiterCache.set(key, limiter);
  return limiter;
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const limiter = getLimiter(limit, windowMs);

  if (!limiter) {
    return checkMemoryRateLimit(key, limit, windowMs);
  }

  const result = await limiter.limit(key);

  return {
    success: result.success,
    remaining: result.remaining,
    resetAt: result.reset,
  };
}