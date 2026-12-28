import type { Request, RequestHandler } from "express";
import { HttpError } from "./errors.ts";
import { redis } from "./redis.ts";

type Limit = { name: string; max: number; seconds: number };

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const limits = {
  login: { name: "login", max: 5, seconds: 15 * MINUTE },
  signup: { name: "signup", max: 30, seconds: HOUR },
  reset: { name: "reset", max: 5, seconds: HOUR },
  browseMember: { name: "browse-member", max: 120, seconds: MINUTE },
  browseVisitor: { name: "browse-visitor", max: 600, seconds: MINUTE },
  post: { name: "post", max: 10, seconds: DAY },
  claim: { name: "claim", max: 5, seconds: DAY },
} satisfies Record<string, Limit>;

// Used only while Redis is down, so the limits never disappear completely.
const backup = new Map<string, { count: number; endsAt: number }>();

function countInMemory(key: string, seconds: number) {
  const now = Date.now();
  if (backup.size > 10_000) backup.clear();
  let entry = backup.get(key);
  if (!entry || entry.endsAt < now) backup.set(key, (entry = { count: 0, endsAt: now + seconds * 1000 }));
  entry.count += 1;
  return { count: entry.count, wait: Math.ceil((entry.endsAt - now) / 1000) };
}

// Adds one to a counter that resets itself. Both steps run together inside Redis,
// so a counter can never be left without an end time.
const COUNT_SCRIPT = `
  local count = redis.call("INCR", KEYS[1])
  if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
  return { count, redis.call("TTL", KEYS[1]) }`;

const keyFor = (limit: Limit, who: string) => `limit:${limit.name}:${who}`;

export async function useLimit(limit: Limit, who: string) {
  const key = keyFor(limit, who);
  let count: number;
  let wait: number;
  try {
    [count, wait] = (await redis.eval(COUNT_SCRIPT, 1, key, limit.seconds)) as [number, number];
  } catch {
    ({ count, wait } = countInMemory(key, limit.seconds));
  }
  if (count > limit.max) throw new TooManyRequests(wait);
}

export async function resetLimit(limit: Limit, who: string) {
  backup.delete(keyFor(limit, who));
  await redis.del(keyFor(limit, who)).catch(() => {});
}

export class TooManyRequests extends HttpError {
  retryAfter: number;

  constructor(seconds: number) {
    const minutes = Math.ceil(seconds / 60);
    const wait =
      seconds < 60 ? `${seconds} seconds` : minutes < 60 ? `${minutes} minutes` : `${Math.ceil(minutes / 60)} hours`;
    super(429, `Too many tries. Please wait ${wait} and try again.`);
    this.retryAfter = seconds;
  }
}

export const addressOf = (req: Request) => req.ip ?? "unknown";

// Members are counted by account. Visitors are counted by address, with a high limit,
// because campus Wi-Fi can put hundreds of students behind one address.
export const limitBrowsing: RequestHandler = async (req, _res, next) => {
  if (req.user) await useLimit(limits.browseMember, String(req.user.id));
  else await useLimit(limits.browseVisitor, addressOf(req));
  next();
};
