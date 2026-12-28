import { Redis } from "ioredis";
import { config } from "../config.ts";
import { logger } from "./logger.ts";

// Fails fast: a slow Redis must never make the site slow.
export const redis = new Redis(config.REDIS_URL, {
  commandTimeout: 200,
  connectTimeout: 2000,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
});

let lastWarning = 0;
redis.on("error", (error) => {
  // While Redis is down this fires on every retry. One line a minute is enough.
  if (Date.now() - lastWarning < 60_000) return;
  lastWarning = Date.now();
  logger.warn({ reason: error.message }, "redis unavailable");
});

// Waits for the first connection, but starts anyway if Redis is down.
export async function waitForRedis(ms = 2000) {
  if (redis.status === "ready") return;
  await Promise.race([
    new Promise<void>((resolve) => redis.once("ready", () => resolve())),
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ]);
}
