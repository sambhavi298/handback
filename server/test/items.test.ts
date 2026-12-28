import { readdir } from "node:fs/promises";
import os from "node:os";
import request from "supertest";
import sharp from "sharp";
import { beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { db } from "../src/lib/db.ts";
import { redis } from "../src/lib/redis.ts";
import { app, itemFields, jpeg, login, makeItem, reset, SECRET } from "./helpers.ts";

beforeEach(reset);

type Me = Awaited<ReturnType<typeof login>>;

async function post(me: Me, photos: Buffer[] = [], changes: Record<string, string> = {}) {
  const call = me.post("/api/items").field({ ...(await itemFields()), ...changes });
  photos.forEach((photo, i) => call.attach("photos", photo, `photo${i}.jpg`));
  return call;
}

test("only the finder and staff ever receive the hidden detail", async () => {
  const finder = await login();
  const other = await login();
  const posted = await post(finder);
  const id = posted.body.item.id;
  await other.put(`/api/items/${id}/save`);
  await other.post(`/api/items/${id}/claims`).send({ proof: "It has a dent near the base" });

  const replies = [
    posted,
    await request(app).get("/api/items"),
    await request(app).get(`/api/items/${id}`),
    await request(app).get(`/api/items?q=whale`),
    await other.get(`/api/items/${id}`),
    await other.get("/api/me/claims"),
    await other.get("/api/me/saves"),
    await other.get("/api/me/posts"),
  ];
  for (const reply of replies) {
    expect(reply.status).toBeLessThan(300);
    expect(JSON.stringify(reply.body)).not.toContain(SECRET);
    expect(JSON.stringify(reply.body)).not.toContain("hiddenDetail");
  }
  expect((await finder.get("/api/me/posts")).body.items[0].hiddenDetail).toBe(SECRET);
});

test("photos become WebP in two sizes, without the GPS location", async () => {
  const photo = await jpeg()
    .withExif({ IFD0: { Make: "TestPhone" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 58/1 0/1" } })
    .toBuffer();
  expect((await sharp(photo).metadata()).exif).toBeDefined();

  const res = await post(await login(), [photo]);
  expect(res.status).toBe(201);
  const [saved] = res.body.item.photos;
  expect(saved).toMatchObject({ width: 1200, height: 900 });
  for (const [url, width] of [[saved.card, 400], [saved.full, 1200]] as const) {
    const file = await request(app).get(url).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on("data", (chunk) => chunks.push(chunk)).on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(file.headers["content-type"]).toBe("image/webp");
    expect(file.headers["cache-control"]).toContain("immutable");
    const info = await sharp(file.body).metadata();
    expect(info).toMatchObject({ format: "webp", width });
    expect(info.exif).toBeUndefined();
  }
});

test("bad uploads are refused and leave no files behind", async () => {
  const me = await login();
  const before = (await readdir(os.tmpdir())).filter((name) => /^[0-9a-f]{32}$/.test(name)).length;
  const good = await jpeg(50, 50).toBuffer();
  expect((await post(me, [good, good, good, good])).status).toBe(400);
  expect((await post(me, [Buffer.alloc(8 * 1024 * 1024 + 1)])).body.fields.photos).toContain("8 MB");
  expect((await post(me, [Buffer.from("<svg onload=alert(1)>")])).status).toBe(400);
  expect((await post(me, [await jpeg(50, 50).gif().toBuffer()])).status).toBe(400);
  expect(await db.item.count()).toBe(0);
  const after = (await readdir(os.tmpdir())).filter((name) => /^[0-9a-f]{32}$/.test(name)).length;
  expect(after).toBeLessThanOrEqual(before);
});

test("cards are posted without a photo", async () => {
  const cards = await db.category.findUniqueOrThrow({ where: { name: "ID and bank cards" } });
  const me = await login();
  const res = await post(me, [await jpeg(50, 50).toBuffer()], { categoryId: String(cards.id) });
  expect(res.status).toBe(400);
  expect((await post(me, [], { categoryId: String(cards.id) })).status).toBe(201);
});

test("form mistakes are explained field by field", async () => {
  const res = await post(await login(), [], { title: "", foundOn: "2999-01-01", hiddenDetail: "x" });
  expect(res.status).toBe(400);
  expect(Object.keys(res.body.fields).sort()).toEqual(["foundOn", "hiddenDetail", "title"]);
});

test("search finds part of a word and treats odd input as plain text", async () => {
  const { user } = await login();
  await makeItem(user.id);
  const search = async (q: string) => (await request(app).get("/api/items").query({ q })).body.items.length;
  expect(await search("wat")).toBe(1);
  expect(await search("SECOND floor")).toBe(1);
  expect(await search("' OR 1=1 --")).toBe(0);
  expect(await search("%")).toBe(0);
  expect(await search("_")).toBe(0);
});

test("a new post between two pages causes no repeats", async () => {
  const { user } = await login();
  for (let i = 0; i < 30; i += 1) await makeItem(user.id);
  const first = (await request(app).get("/api/items")).body;
  expect(first.items).toHaveLength(24);
  await makeItem(user.id);
  const second = (await request(app).get("/api/items").query({ cursor: first.nextCursor })).body;
  expect(second.items).toHaveLength(6);
  expect(second.nextCursor).toBeNull();
  const ids = [...first.items, ...second.items].map((item: { id: number }) => item.id);
  expect(new Set(ids).size).toBe(30);
  expect((await request(app).get("/api/items?limit=51")).status).toBe(400);
});

test("24 and 48 items take the same number of queries", async () => {
  const { user } = await login();
  for (let i = 0; i < 48; i += 1) await makeItem(user.id, { photo: true });
  let queries = 0;
  db.$on("query", () => (queries += 1));
  const countFor = async (limit: number) => {
    queries = 0;
    const res = await request(app).get("/api/items").query({ limit, q: "bottle" });
    expect(res.body.items).toHaveLength(limit);
    return queries;
  };
  const small = await countFor(24);
  const large = await countFor(48);
  expect(small).toBeGreaterThan(0);
  expect(large).toBe(small);
});

test("a change shows at once, even when the old copy was cached", async () => {
  const me = await login();
  const item = await makeItem(me.user.id);
  const read = async () => (await request(app).get(`/api/items/${item.id}`)).body.item.title;
  expect(await read()).toBe("Steel water bottle");
  expect(await redis.exists(`cache:item:${item.id}`)).toBe(1);
  expect((await me.patch(`/api/items/${item.id}`).send({ title: "Blue bottle" })).status).toBe(200);
  expect(await read()).toBe("Blue bottle");
  expect((await db.item.findUniqueOrThrow({ where: { id: item.id } })).description).toBe("Found on the second floor");
});

test("only the finder can edit, and only while the item is open", async () => {
  const me = await login();
  const item = await makeItem(me.user.id);
  expect((await (await login("admin")).patch(`/api/items/${item.id}`).send({ title: "Mine now" })).status).toBe(404);
  await db.item.update({ where: { id: item.id }, data: { status: "returned" } });
  expect((await me.patch(`/api/items/${item.id}`).send({ title: "Too late" })).status).toBe(409);
});

test("the site keeps working while Redis is down", async () => {
  const me = await login();
  const down = () => Promise.reject(new Error("redis is down"));
  const spies = (["get", "set", "del", "eval"] as const).map((name) => vi.spyOn(redis, name).mockImplementation(down as never));
  await makeItem(me.user.id);
  expect((await request(app).get("/api/items")).body.items).toHaveLength(1);
  // The limits still hold: the sixth failed login is refused.
  const guess = () => request(app).post("/api/auth/login").send({ email: "x@example.com", password: "wrong" });
  for (let i = 0; i < 5; i += 1) expect((await guess()).status).toBe(401);
  expect((await guess()).status).toBe(429);
  spies.forEach((spy) => spy.mockRestore());
});

test("saving twice is the same as saving once", async () => {
  const me = await login();
  const item = await makeItem(me.user.id);
  expect((await me.put(`/api/items/${item.id}/save`)).status).toBe(204);
  expect((await me.put(`/api/items/${item.id}/save`)).status).toBe(204);
  expect((await me.get("/api/me")).body.savedIds).toEqual([item.id]);
  await me.delete(`/api/items/${item.id}/save`);
  expect((await me.get("/api/me")).body.savedIds).toEqual([]);
});

test("a query stuck in the database is stopped after 3 seconds", async () => {
  const start = Date.now();
  await expect(db.$queryRaw`SELECT 1 AS one FROM pg_sleep(6)`).rejects.toThrow();
  expect(Date.now() - start).toBeLessThan(4500);
});

test("a slow request gets a clear message in time", async () => {
  const slow = createApp({ requestMs: 100 });
  const spy = vi.spyOn(db.category, "findMany").mockImplementation((() => new Promise(() => {})) as never);
  const res = await request(slow).get("/api/options");
  expect(res.status).toBe(503);
  expect(res.body.error).toContain("taking too long");
  spy.mockRestore();
});

test("long replies are compressed with Brotli", async () => {
  const { user } = await login();
  for (let i = 0; i < 24; i += 1) await makeItem(user.id);
  const res = await request(app).get("/api/items").set("Accept-Encoding", "br").buffer(false);
  expect(res.headers["content-encoding"]).toBe("br");
});

test("the 11th post in a day is refused", async () => {
  const me = await login();
  for (let i = 0; i < 10; i += 1) expect((await post(me)).status).toBe(201);
  expect((await post(me)).status).toBe(429);
});
