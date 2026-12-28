import type { Role } from "@prisma/client";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/lib/db.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { redis, waitForRedis } from "../src/lib/redis.ts";
import { hashToken, newToken } from "../src/lib/sessions.ts";

export const app = createApp();
export const PASSWORD = "correct horse battery";
const passwordHash = await hashPassword(PASSWORD);

// Empties everything except the starting categories and places.
// The audit log refuses changes, so its guard is switched off for this one step.
export async function reset() {
  await waitForRedis();
  await redis.flushdb();
  await db.$transaction([
    db.$executeRaw`ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_change`,
    db.$executeRaw`TRUNCATE users, sessions, items, item_photos, claims, saves, audit_log RESTART IDENTITY CASCADE`,
    db.$executeRaw`ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_change`,
  ]);
}

let count = 0;

// Makes an account and logs it in.
export async function login(role: Role = "member") {
  count += 1;
  const user = await db.user.create({
    data: { name: `Person ${count}`, email: `person${count}@example.com`, passwordHash, role },
  });
  const token = newToken();
  await db.session.create({
    data: { tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + 90 * 86_400_000) },
  });
  const cookie = `__Host-session=${token}`;
  const call = (method: "get" | "post" | "put" | "patch" | "delete") => (path: string) =>
    request(app)[method](path).set("Cookie", cookie);
  return { user, cookie, get: call("get"), post: call("post"), put: call("put"), patch: call("patch"), delete: call("delete") };
}

export const SECRET = "blue whale sticker inside the lid";

export async function makeItem(postedById: number, data: { title?: string; categoryId?: number; photo?: boolean } = {}) {
  const category = await db.category.findUniqueOrThrow({ where: { name: "Bottles" } });
  const place = await db.place.findUniqueOrThrow({ where: { name: "Library" } });
  const { photo, ...rest } = data;
  return db.item.create({
    data: {
      title: "Steel water bottle",
      description: "Found on the second floor",
      categoryId: category.id,
      placeId: place.id,
      foundOn: new Date("2026-12-01"),
      hiddenDetail: SECRET,
      postedById,
      ...rest,
      ...(photo ? { photos: { create: { position: 0, storageKey: crypto.randomUUID(), width: 1200, height: 900 } } } : {}),
    },
  });
}

export const jpeg = (width = 1600, height = 1200) =>
  sharp({ create: { width, height, channels: 3, background: "#3a7" } }).jpeg();

export async function itemFields() {
  const category = await db.category.findUniqueOrThrow({ where: { name: "Bottles" } });
  const place = await db.place.findUniqueOrThrow({ where: { name: "Library" } });
  return {
    title: "Green flask",
    description: "",
    categoryId: String(category.id),
    placeId: String(place.id),
    foundOn: "2026-12-20",
    hiddenDetail: SECRET,
  };
}
