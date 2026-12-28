import request from "supertest";
import { expect, test, vi } from "vitest";
import { db } from "../src/lib/db.ts";
import { app } from "./helpers.ts";

test("the health route says the server and database are up", async () => {
  const res = await request(app).get("/health/ready");
  expect(res.status).toBe(200);
  expect(res.body.status).toBe("ok");
  expect(res.headers["cache-control"]).toBe("no-store");
});

test("the health route fails when the database is down", async () => {
  const spy = vi.spyOn(db, "$queryRaw").mockRejectedValueOnce(new Error("down"));
  const res = await request(app).get("/health/ready");
  expect(res.status).toBe(503);
  spy.mockRestore();
});
