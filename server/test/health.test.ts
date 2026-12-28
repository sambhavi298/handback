import request from "supertest";
import { expect, test } from "vitest";
import { createApp } from "../src/app.ts";

test("GET /health/ready says the server is up", async () => {
  const res = await request(createApp()).get("/health/ready");

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: "ok" });
  expect(res.headers["cache-control"]).toBe("no-store");
});
