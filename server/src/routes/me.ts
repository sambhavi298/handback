import { Router } from "express";
import { db } from "../lib/db.ts";
import { after, newestFirst, page, toPage } from "../lib/input.ts";
import { findItems, publicItem, showItem } from "../lib/items.ts";
import { requires } from "../lib/permissions.ts";

export const meRoutes = Router();

// Who is logged in, and which items they saved. Item data itself is the same for everyone,
// which is what makes it safe to cache.
meRoutes.get("/", async (req, res) => {
  if (!req.user) return void res.json({ user: null, savedIds: [] });
  const saves = await db.save.findMany({ where: { userId: req.user.id }, select: { itemId: true } });
  res.json({ user: req.user, savedIds: saves.map((save) => save.itemId) });
});

meRoutes.use(requires("see own activity"));

meRoutes.get("/claims", async (req, res) => {
  const { cursor, limit } = page.parse(req.query);
  const claims = await db.claim.findMany({
    where: { claimantId: req.user!.id, ...after(cursor) },
    ...newestFirst(limit),
    select: { id: true, proof: true, status: true, createdAt: true, item: { select: { ...publicItem, pickupBy: true } } },
  });
  const found = toPage(claims, limit);
  res.json({
    ...found,
    items: found.items.map(({ item: { pickupBy, ...item }, ...claim }) => ({
      ...claim,
      pickupBy: claim.status === "approved" && item.status === "claimed" ? pickupBy : null,
      item: showItem(item),
    })),
  });
});

// The only member route that returns the hidden detail, and only for the member's own posts.
meRoutes.get("/posts", async (req, res) => {
  const { cursor, limit } = page.parse(req.query);
  const posts = await db.item.findMany({
    where: { postedById: req.user!.id, ...after(cursor) },
    ...newestFirst(limit),
    select: { ...publicItem, hiddenDetail: true },
  });
  const found = toPage(posts, limit);
  res.json({ ...found, items: found.items.map(showItem) });
});

meRoutes.get("/saves", async (req, res) => {
  const { cursor, limit } = page.parse(req.query);
  const where = { saves: { some: { userId: req.user!.id } }, ...after(cursor) };
  const found = toPage(await findItems(where, newestFirst(limit)), limit);
  res.json({ ...found, items: found.items.map(showItem) });
});
