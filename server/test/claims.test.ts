import { beforeEach, expect, test } from "vitest";
import { cleanUp } from "../src/jobs/cleanup.ts";
import { db } from "../src/lib/db.ts";
import { login, makeItem, reset, SECRET } from "./helpers.ts";

beforeEach(reset);

const DAY = 24 * 60 * 60 * 1000;
const proof = "There is a blue whale sticker inside";

async function setup() {
  const finder = await login();
  const owner = await login();
  const desk = await login("staff");
  const item = await makeItem(finder.user.id);
  const claim = async (who = owner) => (await who.post(`/api/items/${item.id}/claims`).send({ proof })).body.claim.id as number;
  const status = async () => (await db.item.findUniqueOrThrow({ where: { id: item.id } })).status;
  return { finder, owner, desk, item, claim, status };
}

test("one item goes from post to return, and every step is in the audit log", async () => {
  const { owner, desk, item, claim, status } = await setup();
  const other = await login();
  const claimId = await claim();
  await claim(other);

  const queue = (await desk.get("/api/desk/claims")).body.items;
  expect(queue).toHaveLength(2);
  expect(queue[0]).toMatchObject({ id: claimId, proof, item: { hiddenDetail: SECRET } });

  expect((await desk.post(`/api/desk/claims/${claimId}/approve`)).status).toBe(200);
  expect(await status()).toBe("claimed");
  expect((await desk.get("/api/desk/claims")).body.items).toHaveLength(0);
  expect((await desk.get("/api/desk/claims?view=pickup")).body.items).toHaveLength(1);
  expect((await owner.get("/api/me/claims")).body.items[0].pickupBy).toBeTruthy();

  expect((await desk.post(`/api/desk/items/${item.id}/return`)).status).toBe(200);
  expect(await status()).toBe("returned");
  expect((await other.get("/api/me/claims")).body.items[0].status).toBe("rejected");

  const admin = await login("admin");
  const actions = (await admin.get("/api/admin/audit")).body.items.map((entry: { action: string }) => entry.action);
  expect(actions).toEqual(["item returned", "claim approved"]);
});

test("a rejected claim leaves the item open for others", async () => {
  const { desk, claim, status } = await setup();
  expect((await desk.post(`/api/desk/claims/${await claim()}/reject`)).status).toBe(200);
  expect(await status()).toBe("open");
  expect(await claim(await login())).toBeGreaterThan(0);
});

test("two approvals at the same moment: only one wins", async () => {
  const { desk, claim } = await setup();
  const ids = [await claim(), await claim(await login()), await claim(await login())];
  const desk2 = await login("admin");
  const replies = await Promise.all(ids.map((id, i) => (i % 2 ? desk2 : desk).post(`/api/desk/claims/${id}/approve`)));
  expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409, 409]);
  expect(await db.claim.count({ where: { status: "approved" } })).toBe(1);
  expect(await db.auditLog.count()).toBe(1);
});

test("nobody decides or collects their own claim", async () => {
  const { desk, item, claim } = await setup();
  const id = await claim(desk);
  expect((await desk.post(`/api/desk/claims/${id}/approve`)).status).toBe(403);
  expect((await desk.post(`/api/desk/claims/${id}/reject`)).status).toBe(403);
  await (await login("admin")).post(`/api/desk/claims/${id}/approve`);
  expect((await desk.post(`/api/desk/items/${item.id}/return`)).status).toBe(403);
});

test("finders cannot claim their own post, and nobody claims twice", async () => {
  const { finder, owner, item, claim } = await setup();
  expect((await finder.post(`/api/items/${item.id}/claims`).send({ proof })).status).toBe(403);
  await claim();
  expect((await owner.post(`/api/items/${item.id}/claims`).send({ proof })).status).toBe(409);
});

test("an item not collected in 7 days opens again", async () => {
  const { desk, claim, status } = await setup();
  const id = await claim();
  await desk.post(`/api/desk/claims/${id}/approve`);
  await cleanUp(new Date(Date.now() + 6 * DAY));
  expect(await status()).toBe("claimed");
  await cleanUp(new Date(Date.now() + 8 * DAY));
  expect(await status()).toBe("open");
  expect((await db.claim.findUniqueOrThrow({ where: { id } })).status).toBe("expired");
  const second = await claim(await login());
  expect((await desk.post(`/api/desk/claims/${second}/approve`)).status).toBe(200);
});

test("an item nobody claims in 60 days is archived, unless a claim is waiting", async () => {
  const { finder, item, claim, status } = await setup();
  const lonely = await makeItem(finder.user.id);
  await claim();
  await cleanUp(new Date(Date.now() + 61 * DAY));
  expect(await status()).toBe("open");
  expect((await db.item.findUniqueOrThrow({ where: { id: lonely.id } })).status).toBe("archived");
  expect(item.id).not.toBe(lonely.id);
});

test("the database itself refuses to break the main rules", async () => {
  const { finder, item, owner } = await setup();
  const photo = { itemId: item.id, storageKey: "x", width: 1, height: 1 };
  await expect(db.itemPhoto.create({ data: { ...photo, position: 3 } })).rejects.toThrow();
  await db.claim.create({ data: { itemId: item.id, claimantId: owner.user.id, proof, status: "approved" } });
  await expect(
    db.claim.create({ data: { itemId: item.id, claimantId: finder.user.id, proof, status: "approved" } }),
  ).rejects.toThrow();
  const entry = await db.auditLog.create({ data: { action: "test", target: "test" } });
  await expect(db.auditLog.update({ where: { id: entry.id }, data: { action: "changed" } })).rejects.toThrow();
  await expect(db.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow();
});

test("removing a post also removes its claims, and is written down", async () => {
  const { desk, item, claim } = await setup();
  await claim();
  expect((await desk.delete(`/api/desk/items/${item.id}`)).status).toBe(204);
  expect(await db.claim.count()).toBe(0);
  expect((await db.auditLog.findFirstOrThrow()).action).toBe("item removed");
});

test("admins change roles and lists, but not their own account", async () => {
  const admin = await login("admin");
  const { user } = await login();
  expect((await admin.patch(`/api/admin/users/${user.id}`).send({ role: "staff" })).body.user.role).toBe("staff");
  expect((await admin.patch(`/api/admin/users/${admin.user.id}`).send({ role: "member" })).status).toBe(403);
  expect((await db.auditLog.findFirstOrThrow()).target).toBe(`account ${user.id}: member to staff`);

  const added = await admin.post("/api/admin/places").send({ name: "Test hall" });
  expect(added.status).toBe(201);
  expect((await admin.post("/api/admin/places").send({ name: "Test hall" })).status).toBe(409);
  expect((await admin.delete(`/api/admin/places/${added.body.place.id}`)).status).toBe(204);
  const item = await makeItem(user.id);
  expect((await admin.delete(`/api/admin/places/${item.placeId}`)).status).toBe(409);
});
