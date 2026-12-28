// Tests the deploy script against a pretend Render and a pretend site. Run: npm run test:deploy
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";

// `breaks`: how the new version fails. `buildDeleted`: Render no longer has the old build.
async function run({ breaks = null, buildDeleted = false } = {}) {
  let running = "old";
  let checks = 0;
  const calls = [];
  const deploys = { old: { id: "old", status: "live", commit: { id: "old" } } };
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const input = body && JSON.parse(body);
    const reply = (status, data) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
    if (req.url === "/health/ready") {
      checks += 1;
      if (running === "new" && (breaks === "health" || (breaks === "later" && checks > 8))) return reply(503, {});
      return reply(200, { version: running });
    }
    if (req.url === "/api/items") return reply(running === "new" && breaks === "browse" ? 500 : 200, { items: [] });
    if (req.url.includes("/deploys?")) return reply(200, [{ deploy: deploys.old }]);
    if (req.url.endsWith("/rollback")) {
      calls.push(`rollback ${input.deployId}`);
      if (buildDeleted) return reply(400, { message: "build not found" });
      running = "old";
      return reply(201, { id: "back" });
    }
    if (req.method === "POST") {
      calls.push(`deploy ${input.commitId}`);
      if (breaks !== "build" || input.commitId === "old") running = input.commitId;
      return reply(201, { id: input.commitId === "old" ? "back" : "new" });
    }
    return reply(200, { status: breaks === "build" && req.url.endsWith("/new") ? "build_failed" : "live" });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const address = `http://localhost:${server.address().port}`;
  const child = spawn(process.execPath, ["scripts/deploy.mjs"], {
    env: { ...process.env, RENDER_API: address, SITE_URL: address, RENDER_API_KEY: "x", RENDER_SERVICE_ID: "srv", COMMIT: "new", SPEED: "0.001" },
  });
  const code = await new Promise((resolve) => child.on("close", resolve));
  server.close();
  server.closeAllConnections();
  return { code, calls, running };
}

test("a good version stays live", async () => {
  assert.deepEqual(await run(), { code: 0, calls: ["deploy new"], running: "new" });
});

for (const breaks of ["build", "health", "browse", "later"]) {
  test(`a version that breaks (${breaks}) is replaced by the last good one`, async () => {
    assert.deepEqual(await run({ breaks }), { code: 1, calls: ["deploy new", "rollback old"], running: "old" });
  });
}

test("if the old build was deleted, the old commit is deployed again", async () => {
  const result = await run({ breaks: "health", buildDeleted: true });
  assert.deepEqual(result, { code: 1, calls: ["deploy new", "rollback old", "deploy old"], running: "old" });
});
