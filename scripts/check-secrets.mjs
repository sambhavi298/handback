// Fails if a key, a password or an unsafe query is about to be published.
// It reads every file Git knows about, plus the built website.
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const rules = [
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/],
  ["AWS or R2 key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Resend key", /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/],
  ["Render key", /\brnd_[A-Za-z0-9]{20,}/],
  ["Grafana token", /\bglc_[A-Za-z0-9+/=]{30,}/],
  ["hosted database address", /(postgres(ql)?|rediss?):\/\/[^\s:@/"'`]+:[^\s@"'`]+@[^\s"'`]*(neon\.tech|upstash\.io)/],
];

const listFolder = (folder) =>
  readdirSync(folder, { recursive: true }).map((name) => path.join(folder, name)).filter((file) => statSync(file).isFile());

const tracked = execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" }).split("\n").filter(Boolean);
const built = existsSync("client/dist") ? listFolder("client/dist") : [];
const problems = [];

for (const file of [...tracked, ...built]) {
  if (!existsSync(file) || /\.(png|webp|jpe?g|woff2|br|ico)$/.test(file)) continue;
  const name = path.basename(file);
  if (/^\.env(\..+)?$/.test(name) && name !== ".env.example") problems.push(`${file}: .env files must not be committed`);
  const text = readFileSync(file, "utf8");
  for (const [label, pattern] of rules) if (pattern.test(text)) problems.push(`${file}: looks like a ${label}`);
  if (/^server[\\/]src/.test(file) && /\$(queryRaw|executeRaw)Unsafe/.test(text)) problems.push(`${file}: unsafe SQL call`);
}

// The names of server settings must never appear in the browser code either.
for (const file of built.filter((name) => name.endsWith(".js"))) {
  const found = readFileSync(file, "utf8").match(/DATABASE_URL|REDIS_URL|RESEND_API_KEY|R2_SECRET_ACCESS_KEY/);
  if (found) problems.push(`${file}: contains ${found[0]}`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`No secrets found in ${tracked.length} project files and ${built.length} built files.`);
