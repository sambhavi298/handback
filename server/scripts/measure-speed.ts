// Measures two things on your local database and prints a table:
//   1. the list written the slow way (N+1 queries) against the real one
//   2. the pages with the cache on and off
import { performance } from "node:perf_hooks";
import type { AddressInfo } from "node:net";
import { config } from "../src/config.ts";
import { createApp } from "../src/app.ts";
import { db } from "../src/lib/db.ts";
import { newestFirst } from "../src/lib/input.ts";
import { findItems } from "../src/lib/items.ts";
import { redis, waitForRedis } from "../src/lib/redis.ts";

const ROUNDS = 200;
const first24 = { take: 24, orderBy: { id: "desc" } } as const;
let queries = 0;
db.$on("query", () => (queries += 1));

// The mistake: one query for the list, then three more for every item in it.
async function slowList() {
  const items = await db.item.findMany({ where: { status: "open" }, ...first24 });
  const full = [];
  for (const item of items) {
    full.push({
      ...item,
      category: await db.category.findUnique({ where: { id: item.categoryId } }),
      place: await db.place.findUnique({ where: { id: item.placeId } }),
      photos: await db.itemPhoto.findMany({ where: { itemId: item.id } }),
    });
  }
  return full;
}

async function measure(name: string, work: () => Promise<unknown>) {
  for (let i = 0; i < 20; i += 1) await work(); // warm up first
  queries = 0;
  const times: number[] = [];
  for (let i = 0; i < ROUNDS; i += 1) {
    const start = performance.now();
    await work();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const at = (part: number) => `${times[Math.floor(ROUNDS * part)]!.toFixed(1)} ms`;
  return { what: name, "queries each": queries / ROUNDS, median: at(0.5), p95: at(0.95) };
}

await waitForRedis();
const total = await db.item.count();
if (total < 25) throw new Error("Add demo data first: npm run seed:demo -w server -- 5000");
const newest = await db.item.findFirstOrThrow({ where: { status: "open" }, orderBy: { id: "desc" } });

const server = createApp({ log: (await import("pino")).pino({ level: "silent" }) }).listen(0);
const address = `http://localhost:${(server.address() as AddressInfo).port}/api`;
const read = async (path: string) => {
  await redis.del("limit:browse-visitor:::1", "limit:browse-visitor:127.0.0.1", "limit:browse-visitor:::ffff:127.0.0.1");
  const res = await fetch(address + path);
  if (!res.ok) throw new Error(`${path} replied ${res.status}`);
  await res.arrayBuffer();
};

const rows = [
  await measure("list, N+1 queries", slowList),
  await measure("list, real version", () => findItems({ status: "open" }, newestFirst(24))),
];
for (const [name, path] of [["Browse page", "/items"], ["one item", `/items/${newest.id}`], ["categories and places", "/options"]] as const) {
  config.CACHE_ENABLED = false;
  rows.push(await measure(`${name}, cache off`, () => read(path)));
  config.CACHE_ENABLED = true;
  rows.push(await measure(`${name}, cache on`, () => read(path)));
}
rows.push(await measure("search, never cached", () => read("/items?q=bottle")));
console.log(`${total} items, ${ROUNDS} rounds each`);
console.table(rows);
server.close();
await db.$disconnect();
redis.disconnect();
