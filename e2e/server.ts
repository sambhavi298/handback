// Starts the real server for the browser tests, on a database that is made new every time.
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { Client } from "pg";

const POSTGRES = process.env.TEST_POSTGRES ?? "postgresql://handback:handback@localhost:55432";
const REDIS = process.env.TEST_REDIS ?? "redis://localhost:16379";

const admin = new Client({ connectionString: `${POSTGRES}/postgres` });
await admin.connect();
await admin.query("DROP DATABASE IF EXISTS handback_e2e WITH (FORCE)");
await admin.end();
rmSync("server/.data/e2e-photos", { recursive: true, force: true });

Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "3200",
  LOG_LEVEL: "error",
  DATABASE_URL: `${POSTGRES}/handback_e2e`,
  REDIS_URL: `${REDIS}/9`,
  PHOTO_DIR: "server/.data/e2e-photos",
});
const { redis, waitForRedis } = await import("../server/src/lib/redis.ts");
await waitForRedis();
await redis.flushdb();
execSync("npx prisma migrate deploy", { cwd: "server", stdio: "pipe" });
execSync("node server/scripts/seed-demo.ts 40", { stdio: "pipe" });
await import("../server/src/index.ts");
