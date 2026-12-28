import { rm } from "node:fs/promises";
import os from "node:os";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { cached, cacheKeys, clearItemCache } from "../lib/cache.ts";
import { db, isDuplicate } from "../lib/db.ts";
import { HttpError } from "../lib/errors.ts";
import { after, id, idParam, newestFirst, page, text, toPage } from "../lib/input.ts";
import { findItems, publicItem, showItem } from "../lib/items.ts";
import { requires } from "../lib/permissions.ts";
import { removePhotos, savePhotos } from "../lib/photos.ts";
import { limitBrowsing, limits, useLimit } from "../lib/rate-limit.ts";

export const itemRoutes = Router();

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const HOURS_AHEAD = 14; // the furthest any time zone is ahead of UTC

const itemInput = z.object({
  title: text("Title", 3, 80),
  description: z.string().trim().max(500, "Description can have at most 500 characters.").default(""),
  categoryId: id,
  placeId: id,
  foundOn: z.iso
    .date("Enter the date you found it.")
    .transform((value) => new Date(value))
    .refine((date) => date.getTime() <= Date.now() + HOURS_AHEAD * 3_600_000, "The date cannot be in the future."),
  hiddenDetail: text("Hidden detail", 5, 300),
});

// Uploads wait on disk, not in memory, because the free server has little memory.
const upload = multer({ dest: os.tmpdir(), limits: { files: 3, fileSize: 8 * 1024 * 1024 } });

// The categories and places, for the filters and the post form.
itemRoutes.get("/options", limitBrowsing, async (_req, res) => {
  const options = await cached(cacheKeys.options, HOUR, async () => {
    const [categories, places] = await Promise.all([
      db.category.findMany({ orderBy: { name: "asc" } }),
      db.place.findMany({ orderBy: { name: "asc" } }),
    ]);
    return { categories, places };
  });
  res.json(options);
});

itemRoutes.get("/items", limitBrowsing, async (req, res) => {
  const query = page
    .extend({ q: z.string().trim().max(100).default(""), category: id.optional(), place: id.optional() })
    .parse(req.query);
  // % and _ mean "anything" in a Postgres search. The backslash makes them ordinary letters.
  const words = query.q.replace(/[\\%_]/g, "\\$&");
  const contains = { contains: words, mode: "insensitive" } as const;
  const where: Prisma.ItemWhereInput = {
    status: "open",
    categoryId: query.category,
    placeId: query.place,
    ...after(query.cursor),
    ...(words ? { OR: [{ title: contains }, { description: contains }] } : {}),
  };
  const load = async () => {
    const found = toPage(await findItems(where, newestFirst(query.limit)), query.limit);
    return { ...found, items: found.items.map(showItem) };
  };
  // Only the plain first page is cached. Searches vary too much to repeat.
  const isFirstPage = !words && !query.category && !query.place && !query.cursor && query.limit === 24;
  res.json(isFirstPage ? await cached(cacheKeys.firstPage, MINUTE, load) : await load());
});

itemRoutes.get("/items/:id", limitBrowsing, async (req, res) => {
  const itemId = idParam.parse(req.params).id;
  const item = await cached(cacheKeys.item(itemId), MINUTE, async () => {
    const found = await db.item.findUnique({ where: { id: itemId }, select: publicItem });
    return found && showItem(found);
  });
  if (!item) throw new HttpError(404, "We could not find that item.");
  res.json({ item });
});

itemRoutes.post("/items", requires("post item"), upload.array("photos", 3), async (req, res) => {
  const files = ((req.files as Express.Multer.File[]) ?? []).map((file) => file.path);
  try {
    const input = itemInput.parse(req.body);
    const category = await db.category.findUnique({ where: { id: input.categoryId } });
    if (!category) throw new HttpError(400, "Please choose a category.", { categoryId: "Choose a category." });
    if (files.length && !category.allowsPhotos) {
      throw new HttpError(400, "Photos are not allowed here.", {
        photos: "Cards are posted without a photo, so no private number is shown.",
      });
    }
    await useLimit(limits.post, String(req.user!.id));
    const photos = await savePhotos(files);
    try {
      const item = await db.item.create({
        data: {
          ...input,
          postedById: req.user!.id,
          photos: { create: photos.map((photo, position) => ({ ...photo, position })) },
        },
        select: publicItem,
      });
      await clearItemCache(item.id);
      res.status(201).json({ item: showItem(item) });
    } catch (error) {
      await removePhotos(photos).catch(() => {});
      throw error;
    }
  } finally {
    await Promise.all(files.map((file) => rm(file, { force: true })));
  }
});

itemRoutes.patch("/items/:id", requires("post item"), async (req, res) => {
  const itemId = idParam.parse(req.params).id;
  const input = itemInput.partial().parse(req.body);
  // partial() keeps the default description, so only change it when it was really sent.
  if (req.body?.description === undefined) delete input.description;
  const item = await db.item.findUnique({ where: { id: itemId }, include: { photos: true } });
  if (!item || item.postedById !== req.user!.id) throw new HttpError(404, "We could not find that item.");
  if (input.categoryId && item.photos.length) {
    const category = await db.category.findUnique({ where: { id: input.categoryId } });
    if (category && !category.allowsPhotos) {
      throw new HttpError(400, "An item with photos cannot move to this category.", {
        categoryId: "Cards are posted without a photo.",
      });
    }
  }
  // The status is part of the condition, in case the desk approved a claim a moment ago.
  const changed = await db.item.updateMany({ where: { id: itemId, status: "open" }, data: input });
  if (!changed.count) throw new HttpError(409, "Only open posts can be edited.");
  await clearItemCache(itemId);
  const updated = await db.item.findUniqueOrThrow({ where: { id: itemId }, select: publicItem });
  res.json({ item: showItem(updated) });
});

itemRoutes.put("/items/:id/save", requires("save item"), async (req, res) => {
  const key = { userId: req.user!.id, itemId: idParam.parse(req.params).id };
  if (!(await db.item.findUnique({ where: { id: key.itemId }, select: { id: true } }))) {
    throw new HttpError(404, "We could not find that item.");
  }
  await db.save.upsert({ where: { userId_itemId: key }, create: key, update: {} });
  res.status(204).end();
});

itemRoutes.delete("/items/:id/save", requires("save item"), async (req, res) => {
  await db.save.deleteMany({ where: { userId: req.user!.id, itemId: idParam.parse(req.params).id } });
  res.status(204).end();
});

itemRoutes.post("/items/:id/claims", requires("claim item"), async (req, res) => {
  const itemId = idParam.parse(req.params).id;
  const { proof } = z.object({ proof: text("Proof", 10, 500) }).parse(req.body);
  const item = await db.item.findUnique({ where: { id: itemId }, select: { status: true, postedById: true } });
  if (!item) throw new HttpError(404, "We could not find that item.");
  if (item.postedById === req.user!.id) throw new HttpError(403, "You posted this item, so you cannot claim it.");
  if (item.status !== "open") throw new HttpError(409, "This item is no longer open for claims.");
  await useLimit(limits.claim, String(req.user!.id));
  try {
    const claim = await db.claim.create({ data: { itemId, claimantId: req.user!.id, proof } });
    res.status(201).json({ claim: { id: claim.id, status: claim.status } });
  } catch (error) {
    if (isDuplicate(error)) throw new HttpError(409, "You have already claimed this item.");
    throw error;
  }
});
