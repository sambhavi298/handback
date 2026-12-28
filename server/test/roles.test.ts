import type { Role } from "@prisma/client";
import request from "supertest";
import { beforeEach, expect, test } from "vitest";
import { db } from "../src/lib/db.ts";
import { app, login, reset } from "./helpers.ts";

beforeEach(reset);

// Every protected route, and the roles that may use it.
const member: Role[] = ["member", "staff", "admin"];
const staff: Role[] = ["staff", "admin"];
const admin: Role[] = ["admin"];
const routes: ["get" | "post" | "put" | "patch" | "delete", string, Role[]][] = [
  ["post", "/api/items", member],
  ["patch", "/api/items/999", member],
  ["put", "/api/items/999/save", member],
  ["delete", "/api/items/999/save", member],
  ["post", "/api/items/999/claims", member],
  ["get", "/api/me/claims", member],
  ["get", "/api/me/posts", member],
  ["get", "/api/me/saves", member],
  ["get", "/api/desk/claims", staff],
  ["post", "/api/desk/claims/999/approve", staff],
  ["post", "/api/desk/claims/999/reject", staff],
  ["post", "/api/desk/items/999/return", staff],
  ["delete", "/api/desk/items/999", staff],
  ["get", "/api/admin/users", admin],
  ["get", "/api/admin/users/999", admin],
  ["patch", "/api/admin/users/999", admin],
  ["get", "/api/admin/audit", admin],
  ["post", "/api/admin/categories", admin],
  ["patch", "/api/admin/categories/999", admin],
  ["delete", "/api/admin/categories/999", admin],
  ["post", "/api/admin/places", admin],
  ["patch", "/api/admin/places/999", admin],
  ["delete", "/api/admin/places/999", admin],
];

test("every protected route lets in exactly the right roles", async () => {
  const people = { member: await login("member"), staff: await login("staff"), admin: await login("admin") };
  for (const [method, path, allowed] of routes) {
    expect((await request(app)[method](path)).status, `visitor ${method} ${path}`).toBe(401);
    for (const role of member) {
      const { status } = await people[role][method](path);
      // Let in means any answer but "log in" or "not allowed": here mostly 400 or 404.
      if (allowed.includes(role)) expect([200, 204, 400, 404, 409], `${role} ${method} ${path}`).toContain(status);
      else expect(status, `${role} ${method} ${path}`).toBe(403);
    }
  }
});

test("visitors can browse", async () => {
  for (const path of ["/api/items", "/api/options", "/api/me"]) expect((await request(app).get(path)).status).toBe(200);
});

test("a demoted account loses access on its next request", async () => {
  const desk = await login("staff");
  expect((await desk.get("/api/desk/claims")).status).toBe(200);
  await db.user.update({ where: { id: desk.user.id }, data: { role: "member" } });
  expect((await desk.get("/api/desk/claims")).status).toBe(403);
});
