import { exec } from "node:child_process";
import { rmSync } from "node:fs";
import { promisify } from "node:util";
import { databaseUrl } from "./databases.ts";

const run = promisify(exec);

// Creates the four test databases if needed and brings their tables up to date.
export default async function setup() {
  await Promise.all(
    [1, 2, 3, 4].map((worker) =>
      run("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: databaseUrl(worker) } }),
    ),
  );
  return () => rmSync("./.data/test-photos", { recursive: true, force: true });
}
