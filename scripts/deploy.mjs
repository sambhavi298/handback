// Deploys one commit to Render, checks the live site, and puts the last good version back if anything is wrong.
// Run by GitHub Actions after every test has passed.
const { RENDER_API_KEY, RENDER_SERVICE_ID, SITE_URL, COMMIT } = process.env;
const API = process.env.RENDER_API ?? "https://api.render.com/v1";
const SECOND = 1000 * Number(process.env.SPEED ?? 1); // the test for this script makes time run faster
const WATCH_SECONDS = 600;
const DEPLOY_LIMIT_SECONDS = 1200;

for (const name of ["RENDER_API_KEY", "RENDER_SERVICE_ID", "SITE_URL", "COMMIT"]) {
  if (!process.env[name]) throw new Error(`${name} is not set`);
}

const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * SECOND));

async function render(path, body) {
  const res = await fetch(`${API}/services/${RENDER_SERVICE_ID}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${RENDER_API_KEY}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Render replied ${res.status} to ${path}: ${await res.text()}`);
  return res.json();
}

const FAILED = ["build_failed", "update_failed", "pre_deploy_failed", "canceled", "deactivated"];

async function waitUntilLive(id) {
  for (let waited = 0; waited < DEPLOY_LIMIT_SECONDS; waited += 10) {
    // One failed question to Render is not a failed deploy. Ask again.
    const status = await render(`/deploys/${id}`).then((deploy) => deploy.status, () => "unknown");
    if (status === "live") return;
    if (FAILED.includes(status)) throw new Error(`the deploy ended as ${status}`);
    await wait(10);
  }
  throw new Error("the deploy took too long");
}

// The site is good when it runs the expected commit, reaches its database and can list items.
async function problemWith(commit) {
  try {
    const health = await fetch(`${SITE_URL}/health/ready`, { signal: AbortSignal.timeout(10_000) });
    if (!health.ok) return `the health route replied ${health.status}`;
    const { version } = await health.json();
    if (commit && version !== commit) return `the site still runs ${version}`;
    const browse = await fetch(`${SITE_URL}/api/items`, { signal: AbortSignal.timeout(10_000) });
    if (!browse.ok) return `the Browse page replied ${browse.status}`;
    if (!Array.isArray((await browse.json()).items)) return "the Browse page has no list of items";
    return null;
  } catch (error) {
    return `the site did not answer (${error.message})`;
  }
}

async function check(commit) {
  let problem;
  for (let i = 0; i < 12; i += 1) {
    problem = await problemWith(commit);
    if (!problem) return;
    await wait(10);
  }
  throw new Error(problem);
}

// One slow answer can happen to anyone. Three bad answers in a row means something is broken.
async function watch(commit) {
  let badInARow = 0;
  for (let waited = 0; waited < WATCH_SECONDS; waited += 15) {
    const problem = await problemWith(commit);
    badInARow = problem ? badInARow + 1 : 0;
    if (problem) console.log(`Warning: ${problem}`);
    if (badInARow === 3) throw new Error(problem);
    await wait(15);
  }
}

const deploys = await render("/deploys?limit=20");
const lastGood = deploys.map((entry) => entry.deploy).find((deploy) => deploy.status === "live");
console.log(lastGood ? `Last good version: ${lastGood.commit?.id}` : "This is the first deploy.");

try {
  const deploy = await render("/deploys", { commitId: COMMIT });
  console.log(`Deploying ${COMMIT}`);
  await waitUntilLive(deploy.id);
  await check(COMMIT);
  console.log("The new version is live. Watching it for 10 minutes.");
  await watch(COMMIT);
  console.log("All good.");
} catch (error) {
  console.error(`The deploy failed: ${error.message}`);
  if (lastGood) {
    const started = Date.now();
    let back;
    try {
      back = await render("/rollback", { deployId: lastGood.id });
    } catch {
      // Render may have deleted the old build. Then build the old commit again.
      console.log("Render no longer has the old build, so the old commit is deployed again.");
      back = await render("/deploys", { commitId: lastGood.commit.id });
    }
    await waitUntilLive(back.id);
    await check(lastGood.commit?.id);
    console.log(`Rolled back to ${lastGood.commit?.id} in ${Math.round((Date.now() - started) / 1000)} seconds.`);
  }
  process.exitCode = 1; // the run must still show as failed
}
