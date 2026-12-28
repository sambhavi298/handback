// Fills your local database with made-up items and three accounts to try the site with.
// The pictures are simple drawings made here, so no real photos are needed.
import sharp from "sharp";
import { config } from "../src/config.ts";
import { db } from "../src/lib/db.ts";
import { clearItemCache } from "../src/lib/cache.ts";
import { hashPassword } from "../src/lib/passwords.ts";
import { cardKey, fullKey } from "../src/lib/photos.ts";
import { redis, waitForRedis } from "../src/lib/redis.ts";
import { storage } from "../src/lib/storage.ts";

if (config.NODE_ENV === "production" || !/@(localhost|127\.0\.0\.1|postgres):/.test(config.DATABASE_URL)) {
  throw new Error("Demo data is only for a local database.");
}
if (await db.item.count()) throw new Error("This database already has items, so nothing was added.");

const PASSWORD = "handback-demo";
const total = Number(process.argv[2] ?? 30);

const bottle = (c: string) => `<rect x="355" y="110" width="90" height="60" rx="10" fill="#33413c"/><path d="M340 170h120q40 40 40 90v210a30 30 0 0 1-30 30H330a30 30 0 0 1-30-30V260q0-50 40-90z" fill="${c}"/><rect x="300" y="300" width="200" height="90" fill="#fff" opacity=".35"/>`;
const bag = (c: string) => `<path d="M320 200q0-90 80-90t80 90" fill="none" stroke="#33413c" stroke-width="22"/><rect x="240" y="180" width="320" height="320" rx="60" fill="${c}"/><rect x="285" y="330" width="230" height="130" rx="20" fill="#000" opacity=".18"/><path d="M285 360h230" stroke="#fff" stroke-width="6" opacity=".6"/>`;
const book = (c: string) => `<rect x="260" y="120" width="290" height="370" rx="12" fill="${c}"/><rect x="260" y="120" width="40" height="370" fill="#000" opacity=".2"/><rect x="335" y="180" width="180" height="70" rx="6" fill="#fff" opacity=".8"/>`;
const keys = (c: string) => `<circle cx="330" cy="230" r="75" fill="none" stroke="${c}" stroke-width="30"/><path d="M385 285 560 460M500 400l45-45M535 435l40-40" stroke="${c}" stroke-width="30" stroke-linecap="round"/><rect x="215" y="330" width="80" height="120" rx="16" fill="#c4412f"/>`;
const umbrella = (c: string) => `<path d="M180 320a220 220 0 0 1 440 0q-36-34-73 0-37-34-74 0-36-34-73 0-37-34-74 0-36-34-73 0-37-34-73 0z" fill="${c}"/><path d="M400 100v350q0 45 40 45t40-40" fill="none" stroke="#6b4a2f" stroke-width="16" stroke-linecap="round"/>`;
const phone = (c: string) => `<rect x="300" y="100" width="200" height="400" rx="34" fill="${c}"/><rect x="316" y="118" width="168" height="364" rx="20" fill="#dfe9e4"/><circle cx="400" cy="140" r="7" fill="${c}"/>`;
const glasses = (c: string) => `<g fill="#fff" fill-opacity=".5" stroke="${c}" stroke-width="18"><rect x="190" y="240" width="180" height="130" rx="50"/><rect x="430" y="240" width="180" height="130" rx="50"/><path d="M370 290q30-26 60 0" fill="none"/></g>`;
const shirt = (c: string) => `<path d="M300 140 200 200l45 105 45-22v217h220V283l45 22 45-105-100-60q-40 45-80 45t-80-45z" fill="${c}"/>`;

const kinds = [
  ["Steel water bottle", "Bottles", bottle, "#8fa8a3", "A strip of red tape around the base"],
  ["Black backpack", "Bags", bag, "#2f3a44", "A cinema ticket in the front pocket"],
  ["Physics notebook", "Books and notes", book, "#2c6e9b", "A drawing of a cat on the last page"],
  ["Bunch of three keys", "Keys", keys, "#b08a2e", "One key has green paint on it"],
  ["Navy umbrella", "Umbrellas", umbrella, "#27406b", "Initials scratched into the handle"],
  ["Phone with a cracked corner", "Electronics", phone, "#22282b", "The lock screen shows a beach"],
  ["Round reading glasses", "Glasses", glasses, "#7a3b2e", "The left arm is held by a tiny screw of another colour"],
  ["Grey hoodie", "Clothing", shirt, "#7d8790", "A laundry mark, H-214, inside the collar"],
  ["Student ID card", "ID and bank cards", null, "", "The surname starts with K"],
  ["Orange sports bottle", "Bottles", bottle, "#df7431", "A gym sticker under the bottom"],
  ["Canvas tote bag", "Bags", bag, "#c9ab78", "A blue pen and a bus pass inside"],
  ["Calculator", "Electronics", phone, "#46525a", "A name in pencil under the battery cover"],
] as const;
const backdrops = ["#e6dfd1", "#d3dfe3", "#e8d9d3", "#d9e2cf", "#dcd8e6"];

async function draw(shape: (color: string) => string, color: string, backdrop: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="1200" height="900"><rect width="800" height="600" fill="${backdrop}"/><rect y="440" width="800" height="160" fill="#000" opacity=".07"/><ellipse cx="400" cy="505" rx="210" ry="22" fill="#000" opacity=".14"/>${shape(color)}</svg>`;
  const storageKey = crypto.randomUUID();
  const full = sharp(Buffer.from(svg));
  await Promise.all([
    full.clone().webp({ quality: 80 }).toBuffer().then((file) => storage.put(fullKey(storageKey), file)),
    full.clone().resize(400).webp({ quality: 75 }).toBuffer().then((file) => storage.put(cardKey(storageKey), file)),
  ]);
  return { position: 0, storageKey, width: 1200, height: 900 };
}

const passwordHash = await hashPassword(PASSWORD);
const people = [];
for (const [name, email, role] of [
  ["Demo Admin", "admin@example.com", "admin"],
  ["Demo Desk", "desk@example.com", "staff"],
  ["Demo Finder", "finder@example.com", "member"],
  ["Demo Owner", "owner@example.com", "member"],
] as const) {
  people.push(await db.user.upsert({ where: { email }, create: { name, email, role, passwordHash }, update: {} }));
}
const [, , finder, owner] = people;
const categories = new Map((await db.category.findMany()).map((category) => [category.name, category.id]));
const places = await db.place.findMany();
// One drawing per kind, shared by all its copies, so thousands of items are quick to make.
const drawings = await Promise.all(kinds.map(([, , shape, color], i) => (shape ? draw(shape, color, backdrops[i % 5]!) : null)));

// Added 1,000 at a time. The highest number goes in first, so number 0 ends up as the newest.
const order = Array.from({ length: total }, (_, i) => total - 1 - i);
for (let start = 0; start < total; start += 1000) {
  const batch = order.slice(start, start + 1000);
  const added = await db.item.createManyAndReturn({
    select: { id: true },
    data: batch.map((i) => {
      const [title, category, , , hiddenDetail] = kinds[i % kinds.length]!;
      return {
        title,
        description: drawings[i % kinds.length] ? "Handed to the desk in good condition." : "Bring another proof of identity to collect it.",
        hiddenDetail,
        categoryId: categories.get(category)!,
        placeId: places[(i * 7) % places.length]!.id,
        foundOn: new Date(Date.now() - (i % 28) * 86_400_000),
        postedById: finder!.id,
      };
    }),
  });
  await db.itemPhoto.createMany({
    data: added.flatMap(({ id }, n) => {
      const drawing = drawings[batch[n]! % kinds.length];
      return drawing ? [{ ...drawing, itemId: id }] : [];
    }),
  });
}
const newest = await db.item.findMany({ orderBy: { id: "desc" }, take: 2 });
await db.claim.createMany({
  data: [
    { itemId: newest[0]!.id, claimantId: owner!.id, proof: "It has red tape near the bottom, I put it there to tell it apart." },
    { itemId: newest[1]!.id, claimantId: owner!.id, proof: "It is black and it is mine." },
  ],
});
await waitForRedis();
await clearItemCache();
console.log(`Added ${total} items. Log in as admin@, desk@, finder@ or owner@example.com with the password ${PASSWORD}`);
await db.$disconnect();
redis.disconnect();
