import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.ts";
import { cacheKeys, clearCache } from "../lib/cache.ts";
import { db } from "../lib/db.ts";
import { HttpError } from "../lib/errors.ts";
import { after, idParam, newestFirst, page, text, toPage } from "../lib/input.ts";
import { requires } from "../lib/permissions.ts";

export const adminRoutes = Router();

const accounts = requires("manage accounts");
const lists = requires("manage lists");
const account = { id: true, name: true, email: true, role: true, isSuspended: true, createdAt: true } as const;

adminRoutes.get("/users", accounts, async (req, res) => {
  const { q, cursor, limit } = page.extend({ q: z.string().trim().max(100).default("") }).parse(req.query);
  const contains = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
  const users = await db.user.findMany({
    where: { ...after(cursor), ...(q ? { OR: [{ email: contains }, { name: contains }] } : {}) },
    ...newestFirst(limit),
    select: account,
  });
  res.json(toPage(users, limit));
});

adminRoutes.get("/users/:id", accounts, async (req, res) => {
  const user = await db.user.findUnique({ where: { id: idParam.parse(req.params).id }, select: account });
  if (!user) throw new HttpError(404, "We could not find that account.");
  res.json({ user });
});

adminRoutes.patch("/users/:id", accounts, async (req, res) => {
  const userId = idParam.parse(req.params).id;
  const input = z
    .object({ role: z.enum(["member", "staff", "admin"]).optional(), isSuspended: z.boolean().optional() })
    .parse(req.body);
  // Also means there is always at least one admin left.
  if (userId === req.user!.id) throw new HttpError(403, "You cannot change your own account.");
  const user = await db.$transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id: userId } });
    if (!before) throw new HttpError(404, "We could not find that account.");
    const updated = await tx.user.update({ where: { id: userId }, data: input, select: account });
    if (updated.role !== before.role) {
      await writeAudit(tx, req.user!.id, "role changed", `account ${userId}: ${before.role} to ${updated.role}`);
    }
    if (updated.isSuspended !== before.isSuspended) {
      await writeAudit(tx, req.user!.id, updated.isSuspended ? "account suspended" : "account restored", `account ${userId}`);
      if (updated.isSuspended) await tx.session.deleteMany({ where: { userId } });
    }
    return updated;
  });
  res.json({ user });
});

const categoryInput = z.object({ name: text("Name", 2, 40), allowsPhotos: z.boolean().default(true) });
const placeInput = z.object({ name: text("Name", 2, 40) });

adminRoutes.post("/categories", lists, async (req, res) => {
  const category = await db.category.create({ data: categoryInput.parse(req.body) });
  await clearCache(cacheKeys.options);
  res.status(201).json({ category });
});

adminRoutes.delete("/categories/:id", lists, async (req, res) => {
  await db.category.delete({ where: { id: idParam.parse(req.params).id } });
  await clearCache(cacheKeys.options);
  res.status(204).end();
});

adminRoutes.post("/places", lists, async (req, res) => {
  const place = await db.place.create({ data: placeInput.parse(req.body) });
  await clearCache(cacheKeys.options);
  res.status(201).json({ place });
});

adminRoutes.delete("/places/:id", lists, async (req, res) => {
  await db.place.delete({ where: { id: idParam.parse(req.params).id } });
  await clearCache(cacheKeys.options);
  res.status(204).end();
});

// A rename shows up on cached item pages within a minute, when their copies run out.
adminRoutes.patch("/categories/:id", lists, async (req, res) => {
  const data = z.object({ name: text("Name", 2, 40).optional(), allowsPhotos: z.boolean().optional() }).parse(req.body);
  const category = await db.category.update({ where: { id: idParam.parse(req.params).id }, data });
  await clearCache(cacheKeys.options, cacheKeys.firstPage);
  res.json({ category });
});

adminRoutes.patch("/places/:id", lists, async (req, res) => {
  const place = await db.place.update({ where: { id: idParam.parse(req.params).id }, data: placeInput.parse(req.body) });
  await clearCache(cacheKeys.options, cacheKeys.firstPage);
  res.json({ place });
});

adminRoutes.get("/audit", requires("read audit log"), async (req, res) => {
  const { cursor, limit } = page.parse(req.query);
  const entries = await db.auditLog.findMany({
    where: after(cursor),
    ...newestFirst(limit),
    include: { actor: { select: { name: true, email: true } } },
  });
  res.json(toPage(entries, limit));
});
