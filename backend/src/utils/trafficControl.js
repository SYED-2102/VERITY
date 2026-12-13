import Redis from "ioredis";

let redisClient = null;
let redisAvailable = false;

const REDIS_URL = (process.env.REDIS_URL || "").trim();

if (REDIS_URL) {
  try {
    redisClient = new Redis(REDIS_URL, {
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
      lazyConnect: true
    });

    redisClient
      .connect()
      .then(() => {
        redisAvailable = true;
        console.log("[Verity TrafficControl] Connected to Redis for rate-limiting & response caching.");
      })
      .catch((err) => {
        console.warn("[Verity TrafficControl] Redis connection failed, falling back to in-memory store:", err.message);
        redisAvailable = false;
      });

    redisClient.on("error", () => {
      redisAvailable = false;
    });
  } catch (err) {
    console.warn("[Verity TrafficControl] Redis initialization error, using in-memory store:", err.message);
    redisAvailable = false;
  }
} else {
  console.log("[Verity TrafficControl] REDIS_URL not configured. Operating with high-performance in-memory fallback.");
}

const memoryStore = new Map();

// Periodic cleanup of expired entries in memory store
setInterval(() => {
  const now = Date.now();
  for (const [key, item] of memoryStore.entries()) {
    if (item.expiresAt && item.expiresAt <= now) {
      memoryStore.delete(key);
    }
  }
}, 60000);

export async function getCache(key) {
  if (redisAvailable && redisClient) {
    try {
      const data = await redisClient.get(key);
      return data ? JSON.parse(data) : null;
    } catch {
      // Fallback to memory
    }
  }
  const item = memoryStore.get(key);
  if (!item) return null;
  if (item.expiresAt && item.expiresAt <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return item.value;
}

export async function setCache(key, value, ttlSeconds = 60) {
  if (redisAvailable && redisClient) {
    try {
      await redisClient.set(key, JSON.stringify(value), "EX", ttlSeconds);
      return;
    } catch {
      // Fallback to memory
    }
  }
  memoryStore.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000
  });
}

export async function invalidateCachePattern(prefix) {
  if (redisAvailable && redisClient) {
    try {
      const keys = await redisClient.keys(`${prefix}*`);
      if (keys.length > 0) {
        await redisClient.del(keys);
      }
    } catch {
      // Fallback
    }
  }
  for (const key of memoryStore.keys()) {
    if (key.startsWith(prefix)) {
      memoryStore.delete(key);
    }
  }
}

export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 100, keyPrefix = "rl" } = {}) {
  return async (req, res, next) => {
    try {
      const clientIp = req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "127.0.0.1";
      const key = `${keyPrefix}:${clientIp}`;
      const now = Date.now();

      let hits = null;
      let resetTime = now + windowMs;

      if (redisAvailable && redisClient) {
        try {
          const currentHits = await redisClient.incr(key);
          if (currentHits === 1) {
            await redisClient.pexpire(key, windowMs);
          }
          hits = currentHits;
          const pttl = await redisClient.pttl(key);
          resetTime = now + (pttl > 0 ? pttl : windowMs);
        } catch {
          hits = null;
        }
      }

      if (hits === null) {
        const item = memoryStore.get(key);
        if (!item || item.expiresAt <= now) {
          hits = 1;
          resetTime = now + windowMs;
          memoryStore.set(key, { value: { count: 1 }, expiresAt: resetTime });
        } else {
          item.value.count += 1;
          hits = item.value.count;
          resetTime = item.expiresAt;
        }
      }

      res.setHeader("X-RateLimit-Limit", max);
      res.setHeader("X-RateLimit-Remaining", Math.max(0, max - hits));
      res.setHeader("X-RateLimit-Reset", Math.ceil(resetTime / 1000));

      if (hits > max) {
        const retryAfterSeconds = Math.max(1, Math.ceil((resetTime - now) / 1000));
        res.setHeader("Retry-After", retryAfterSeconds);
        return res.status(429).json({
          error: "Too many requests. Please try again later.",
          retryAfterSeconds
        });
      }

      next();
    } catch {
      next(); // Fail-open to protect operational availability
    }
  };
}
