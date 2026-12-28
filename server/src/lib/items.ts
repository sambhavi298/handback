import type { Prisma } from "@prisma/client";
import { db } from "./db.ts";
import { cardKey, fullKey } from "./photos.ts";

// The columns everyone may see. The hidden detail is left out here, so it is never even
// read from the database for a public page.
export const publicItem = {
  id: true,
  title: true,
  description: true,
  foundOn: true,
  status: true,
  category: { select: { id: true, name: true } },
  place: { select: { id: true, name: true } },
  photos: { select: { storageKey: true, width: true, height: true }, orderBy: { position: "asc" } },
} satisfies Prisma.ItemSelect;

type PublicItem = Prisma.ItemGetPayload<{ select: typeof publicItem }>;

export function showItem<T extends PublicItem>(item: T) {
  return {
    ...item,
    foundOn: item.foundOn.toISOString().slice(0, 10),
    photos: item.photos.map(({ storageKey, width, height }) => ({
      card: `/photos/${cardKey(storageKey)}`,
      full: `/photos/${fullKey(storageKey)}`,
      width,
      height,
    })),
  };
}

// Prisma fetches the items, then all their categories, places and photos in one query each.
// The number of queries stays the same however many items there are.
export function findItems(where: Prisma.ItemWhereInput, paging: { take: number; orderBy: { id: "desc" } }) {
  return db.item.findMany({ where, ...paging, select: publicItem });
}
