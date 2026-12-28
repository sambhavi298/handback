import { Writable } from "node:stream";
import { pino } from "pino";
import request from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { db } from "../src/lib/db.ts";
import { mailer } from "../src/lib/email.ts";
import { app, login, PASSWORD, reset } from "./helpers.ts";

beforeEach(reset);

const tryLogin = (email: string, password: string) => request(app).post("/api/auth/login").send({ email, password });

test("sign up stores an Argon2id hash and sets a safe cookie", async () => {
  const res = await request(app).post("/api/auth/signup").send({ name: "Asha", email: "Asha@Example.com", password: PASSWORD });
  expect(res.status).toBe(201);
  expect(res.body.user).toMatchObject({ email: "asha@example.com", role: "member" });
  expect(JSON.stringify(res.body)).not.toContain("argon2");

  const cookie = res.headers["set-cookie"]![0]!;
  expect(cookie).toMatch(/^__Host-session=/);
  for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/", "Max-Age=604800"]) expect(cookie).toContain(part);
  expect(cookie).not.toContain("Domain");

  const user = await db.user.findUniqueOrThrow({ where: { email: "asha@example.com" } });
  expect(user.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  const token = cookie.split(";")[0]!.split("=")[1]!;
  const session = await db.session.findFirstOrThrow();
  expect(session.tokenHash).not.toContain(token);
});

test("nobody can sign up as staff", async () => {
  const res = await request(app).post("/api/auth/signup").send({ name: "Eve", email: "eve@example.com", password: PASSWORD, role: "admin" });
  expect(res.body.user.role).toBe("member");
});

test("a wrong password and an unknown email give the same reply", async () => {
  const { user } = await login();
  const wrong = await tryLogin(user.email, "not the password");
  const unknown = await tryLogin("nobody@example.com", "not the password");
  expect(wrong.status).toBe(401);
  expect(unknown.status).toBe(401);
  expect(wrong.body).toEqual(unknown.body);
});

test("the sixth failed login is refused with a wait time, even with the right password", async () => {
  const { user } = await login();
  for (let i = 0; i < 5; i += 1) expect((await tryLogin(user.email, "wrong password")).status).toBe(401);
  const res = await tryLogin(user.email, PASSWORD);
  expect(res.status).toBe(429);
  expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
});

test("a correct login clears the failed tries", async () => {
  const { user } = await login();
  for (let round = 0; round < 2; round += 1) {
    for (let i = 0; i < 4; i += 1) await tryLogin(user.email, "wrong password");
    expect((await tryLogin(user.email, PASSWORD)).status).toBe(200);
  }
});

test("logging out ends the session on the server", async () => {
  const me = await login();
  expect((await me.get("/api/me")).body.user.id).toBe(me.user.id);
  expect((await me.post("/api/auth/logout")).status).toBe(204);
  expect((await me.get("/api/me")).body.user).toBeNull();
});

test("a reset link works once and logs out every device", async () => {
  const deliver = vi.spyOn(mailer, "deliver").mockResolvedValue();
  const me = await login();
  const known = await request(app).post("/api/auth/forgot").send({ email: me.user.email });
  const unknown = await request(app).post("/api/auth/forgot").send({ email: "nobody@example.com" });
  expect(known.body).toEqual(unknown.body);
  expect(deliver).toHaveBeenCalledTimes(1);

  const token = deliver.mock.calls[0]![0].text.match(/reset#(\S+)/)![1];
  const password = "a brand new password";
  expect((await request(app).post("/api/auth/reset").send({ token, password })).status).toBe(200);
  expect((await request(app).post("/api/auth/reset").send({ token, password })).status).toBe(400);
  expect((await me.get("/api/me")).body.user).toBeNull();
  expect((await tryLogin(me.user.email, password)).status).toBe(200);
  deliver.mockRestore();
});

test("a suspended account is locked out at once", async () => {
  const me = await login();
  await db.user.update({ where: { id: me.user.id }, data: { isSuspended: true } });
  expect((await me.get("/api/me")).body.user).toBeNull();
  expect((await tryLogin(me.user.email, PASSWORD)).status).toBe(403);
});

test("requests from another site are refused", async () => {
  const me = await login();
  expect((await me.post("/api/auth/logout").set("Sec-Fetch-Site", "cross-site")).status).toBe(403);
});

test("the log has one line per request and no private data", async () => {
  const lines: string[] = [];
  const stream = new Writable({ write: (chunk, _encoding, done) => (lines.push(String(chunk)), done()) });
  const { user } = await login();
  const logged = createApp({ log: pino({ level: "info" }, stream) });
  const res = await request(logged).post("/api/auth/login?q=private-search").send({ email: user.email, password: PASSWORD });
  await vi.waitFor(() => expect(lines).toHaveLength(1));
  await request(logged).get("/api/me/claims");
  await vi.waitFor(() => expect(lines).toHaveLength(2));
  expect(lines[1]!.match(/"status"/g)).toHaveLength(1); // a refused request is also described once
  const line = JSON.parse(lines[0]!);
  expect(line).toMatchObject({ method: "POST", route: "/api/auth/login", status: 200, requestId: res.headers["x-request-id"] });
  expect(line.durationMs).toBeGreaterThan(0);
  expect(lines[0]!.match(/"status"/g)).toHaveLength(1);
  for (const secret of [PASSWORD, "__Host-session", "private-search", user.email]) expect(lines[0]).not.toContain(secret);
});
