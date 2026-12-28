import { z } from "zod";

// Shared checks for data that arrives from the browser.
const MAX_ID = 2_147_483_647; // the largest whole number a Postgres id can hold

export const id = z.coerce.number().int().positive().max(MAX_ID);
export const idParam = z.object({ id });

export const text = (label: string, min: number, max: number) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(min, min === 1 ? `${label} is required.` : `${label} needs at least ${min} characters.`)
    .max(max, `${label} can have at most ${max} characters.`);

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address."));
export const password = z
  .string({ error: "Password is required." })
  .min(10, "Use at least 10 characters.")
  .max(128, "Use at most 128 characters.");

// Lists that grow are read a page at a time. The next page starts after the last id seen,
// so rows added in the meantime never cause repeats.
export const page = z.object({ cursor: id.optional(), limit: z.coerce.number().int().min(1).max(50).default(24) });

export function toPage<T extends { id: number }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.id : null };
}

// "id below the last one seen" still works when that last row has since been deleted.
export const after = (cursor?: number) => (cursor ? { id: { lt: cursor } } : {});

// One extra row tells us whether there is another page.
export const newestFirst = (limit: number) => ({ take: limit + 1, orderBy: { id: "desc" as const } });
