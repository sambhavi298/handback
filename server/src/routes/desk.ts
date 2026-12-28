import { Router } from "express";
import { z } from "zod";
import { writeAudit } from "../lib/audit.ts";
import { clearItemCache } from "../lib/cache.ts";
import { db, isDuplicate, type Tx } from "../lib/db.ts";
import { sendEmail } from "../lib/email.ts";
import { HttpError } from "../lib/errors.ts";
import { idParam, page, toPage } from "../lib/input.ts";
import { publicItem, showItem } from "../lib/items.ts";
import { logger } from "../lib/logger.ts";
import { requires } from "../lib/permissions.ts";
import { removePhotos } from "../lib/photos.ts";

export const deskRoutes = Router();

const PICKUP_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;
const decide = requires("decide claims");

const claimSelect = {
  id: true,
  proof: true,
  createdAt: true,
  claimant: { select: { id: true, name: true, email: true, role: true } },
  item: { select: { ...publicItem, hiddenDetail: true, pickupBy: true } },
} as const;

// Waiting claims, or claims ready for pickup. Oldest first, so nobody is forgotten.
deskRoutes.get("/claims", decide, async (req, res) => {
  const { view, cursor, limit } = page.extend({ view: z.enum(["waiting", "pickup"]).default("waiting") }).parse(req.query);
  const where =
    view === "waiting"
      ? ({ status: "waiting", item: { status: "open" } } as const)
      : ({ status: "approved", item: { status: "claimed" } } as const);
  const claims = await db.claim.findMany({
    where: { ...where, ...(cursor ? { id: { gt: cursor } } : {}) },
    orderBy: { id: "asc" },
    take: limit + 1,
    select: claimSelect,
  });
  const found = toPage(claims, limit);
  res.json({ ...found, items: found.items.map((claim) => ({ ...claim, item: showItem(claim.item) })) });
});

// Nobody can decide a claim they made themselves, whatever their role.
async function findWaitingClaim(tx: Tx, claimId: number, staffId: number) {
  const claim = await tx.claim.findUnique({ where: { id: claimId }, include: { item: true, claimant: true } });
  if (!claim) throw new HttpError(404, "We could not find that claim.");
  if (claim.claimantId === staffId) throw new HttpError(403, "You cannot decide your own claim.");
  if (claim.status !== "waiting") throw new HttpError(409, "This claim has already been decided.");
  return claim;
}

deskRoutes.post("/claims/:id/approve", decide, async (req, res) => {
  const claimId = idParam.parse(req.params).id;
  const staffId = req.user!.id;
  const pickupBy = new Date(Date.now() + PICKUP_DAYS * DAY);
  const taken = new HttpError(409, "Another claim for this item was already approved.");
  const claim = await db
    .$transaction(async (tx) => {
      const found = await findWaitingClaim(tx, claimId, staffId);
      // Each update also checks the old status. If two staff press Approve together,
      // the second one changes nothing and is told so.
      const item = await tx.item.updateMany({
        where: { id: found.itemId, status: "open" },
        data: { status: "claimed", pickupBy },
      });
      if (!item.count) throw taken;
      const updated = await tx.claim.updateMany({
        where: { id: claimId, status: "waiting" },
        data: { status: "approved", decidedById: staffId },
      });
      if (!updated.count) throw new HttpError(409, "This claim has already been decided.");
      await writeAudit(tx, staffId, "claim approved", `claim ${claimId}, item ${found.itemId}`);
      return found;
    })
    .catch((error) => {
      // The last line of defence: the database allows one approved claim per item.
      throw isDuplicate(error) ? taken : error;
    });
  await clearItemCache(claim.itemId);
  sendEmail({
    to: claim.claimant.email,
    subject: `Your claim for "${claim.item.title}" was approved`,
    text: `Hello ${claim.claimant.name},\n\nYour proof matched. Please collect item no. ${claim.itemId} from the desk by ${pickupBy.toDateString()}. After that it opens to other claims again.`,
  });
  res.json({ claim: { id: claimId, status: "approved" }, pickupBy });
});

deskRoutes.post("/claims/:id/reject", decide, async (req, res) => {
  const claimId = idParam.parse(req.params).id;
  const staffId = req.user!.id;
  const claim = await db.$transaction(async (tx) => {
    const found = await findWaitingClaim(tx, claimId, staffId);
    const updated = await tx.claim.updateMany({
      where: { id: claimId, status: "waiting" },
      data: { status: "rejected", decidedById: staffId },
    });
    if (!updated.count) throw new HttpError(409, "This claim has already been decided.");
    await writeAudit(tx, staffId, "claim rejected", `claim ${claimId}, item ${found.itemId}`);
    return found;
  });
  sendEmail({
    to: claim.claimant.email,
    subject: `Your claim for "${claim.item.title}" was not approved`,
    text: `Hello ${claim.claimant.name},\n\nYour description did not match item no. ${claim.itemId}. If you think this is a mistake, please visit the desk.`,
  });
  res.json({ claim: { id: claimId, status: "rejected" } });
});

deskRoutes.post("/items/:id/return", decide, async (req, res) => {
  const itemId = idParam.parse(req.params).id;
  const staffId = req.user!.id;
  await db.$transaction(async (tx) => {
    const claim = await tx.claim.findFirst({ where: { itemId, status: "approved" } });
    if (claim?.claimantId === staffId) throw new HttpError(403, "You cannot hand an item to yourself.");
    const updated = await tx.item.updateMany({
      where: { id: itemId, status: "claimed" },
      data: { status: "returned", pickupBy: null },
    });
    if (!updated.count) throw new HttpError(409, "This item is not waiting for pickup.");
    // Everyone else who was still waiting now has an answer.
    await tx.claim.updateMany({ where: { itemId, status: "waiting" }, data: { status: "rejected", decidedById: staffId } });
    await writeAudit(tx, staffId, "item returned", `item ${itemId}`);
  });
  await clearItemCache(itemId);
  res.json({ item: { id: itemId, status: "returned" } });
});

deskRoutes.delete("/items/:id", requires("remove any item"), async (req, res) => {
  const itemId = idParam.parse(req.params).id;
  const item = await db.$transaction(async (tx) => {
    const removed = await tx.item.findUnique({ where: { id: itemId }, include: { photos: true } });
    if (!removed) throw new HttpError(404, "We could not find that item.");
    await tx.item.delete({ where: { id: itemId } });
    await writeAudit(tx, req.user!.id, "item removed", `item ${itemId}: ${removed.title}`);
    return removed;
  });
  await clearItemCache(itemId);
  // The post is already gone. A photo left behind is logged, not shown as an error.
  await removePhotos(item.photos).catch((error: Error) => logger.error({ reason: error.message }, "photo clean-up failed"));
  res.status(204).end();
});
