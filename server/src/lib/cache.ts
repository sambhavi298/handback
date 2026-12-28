import { config } from "../config.ts";
import { redis } from "./redis.ts";

export const cacheKeys = {
  firstPage: "cache:items:first-page",
  item: (id: number) => `cache:item:${id}`,
  options: "cache:options",
};

// Returns the cached copy, or loads a fresh one and keeps it for `seconds`.
// If Redis is down, both calls fail quietly and Postgres answers.
export async function cached<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
  if (!config.CACHE_ENABLED) return load();
  const hit = await redis.get(key).catch(() => null);
  if (hit) return JSON.parse(hit) as T;
  const value = await load();
  await redis.set(key, JSON.stringify(value), "EX", seconds).catch(() => {});
  return value;
}

export async function clearCache(...keys: string[]) {
  if (keys.length) await redis.del(...keys).catch(() => {});
}

// Any change to an item can change its own page and the first Browse page.
export function clearItemCache(...ids: number[]) {
  return clearCache(cacheKeys.firstPage, ...ids.map(cacheKeys.item));
}
