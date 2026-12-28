import { writeAudit } from "../lib/audit.ts";
import { clearItemCache } from "../lib/cache.ts";
import { db } from "../lib/db.ts";
import { logger } from "../lib/logger.ts";

const HOUR = 60 * 60 * 1000;
const ARCHIVE_AFTER_DAYS = 60;

// Applies the two time rules and removes old sessions. Safe to run at any time, any number of times.
export async function cleanUp(now = new Date()) {
  // Approved but not collected in time: the claim expires and the item opens again.
  const late = await db.item.findMany({ where: { status: "claimed", pickupBy: { lt: now } }, select: { id: true } });
  for (const { id } of late) {
    await db.$transaction(async (tx) => {
      const opened = await tx.item.updateMany({
        where: { id, status: "claimed", pickupBy: { lt: now } },
        data: { status: "open", pickupBy: null },
      });
      if (!opened.count) return; // it was handed over a moment ago
      await tx.claim.updateMany({ where: { itemId: id, status: "approved" }, data: { status: "expired" } });
      await writeAudit(tx, null, "pickup expired", `item ${id}`);
    });
  }

  // Open for 60 days and nobody is waiting for an answer: archive it.
  const old = new Date(now.getTime() - ARCHIVE_AFTER_DAYS * 24 * HOUR);
  const forgotten = await db.item.updateManyAndReturn({
    where: { status: "open", createdAt: { lt: old }, claims: { none: { status: "waiting" } } },
    data: { status: "archived" },
    select: { id: true },
  });

  const sessions = await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await clearItemCache(...late.map((item) => item.id), ...forgotten.map((item) => item.id));
  return { reopened: late.length, archived: forgotten.length, sessions: sessions.count };
}

// Runs at start-up and then every hour, because the free server sleeps and could miss a daily time.
export function scheduleCleanUp() {
  const run = () =>
    cleanUp().then(
      (result) => logger.info(result, "clean-up finished"),
      (error: Error) => logger.error({ reason: error.message }, "clean-up failed"),
    );
  void run();
  return setInterval(run, HOUR);
}
