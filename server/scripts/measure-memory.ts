// Posts several large photos at the same moment and prints the most memory the server used.
// Start a server first, then: node scripts/measure-memory.ts http://localhost:3000 <Docker container name>
import { execSync } from "node:child_process";
import sharp from "sharp";

const [site = "http://localhost:3000", container = "handback-app"] = process.argv.slice(2);
const PEOPLE = 6;

// Random dots do not compress well, so this is close to the largest photo we accept.
const width = 4000;
const height = 3000;
const noise = Buffer.alloc(width * height * 3);
for (let i = 0; i < noise.length; i += 1) noise[i] = (i * 7919 + (i >> 7) * 31) & 127;
const photo = await sharp(noise, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toBuffer();
console.log(`Each photo: ${width}x${height}, ${(photo.length / 1048576).toFixed(1)} MB. ${PEOPLE} people post 3 each at once.`);

const cookies = await Promise.all(
  Array.from({ length: PEOPLE }, async (_, i) => {
    const res = await fetch(`${site}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Load", email: `load${i}-${Date.now()}@example.com`, password: "load test password" }),
    });
    if (!res.ok) throw new Error(`Sign up replied ${res.status}`);
    return res.headers.get("set-cookie")!.split(";")[0]!;
  }),
);
const options = (await (await fetch(`${site}/api/options`)).json()) as { categories: { id: number; allowsPhotos: boolean }[]; places: { id: number }[] };

const memory = () => {
  const used = execSync(`docker stats --no-stream --format "{{.MemUsage}}" ${container}`, { encoding: "utf8" }).match(/([\d.]+)(\w+)/)!;
  return Number(used[1]) * (used[2] === "GiB" ? 1024 : 1);
};
console.log(`Before: ${memory().toFixed(0)} MB`);

const start = Date.now();
const posts = Promise.all(
  cookies.map(async (cookie) => {
    const form = new FormData();
    const fields = { title: "Load test", categoryId: options.categories.find((c) => c.allowsPhotos)!.id, placeId: options.places[0]!.id, foundOn: "2026-12-01", hiddenDetail: "load test" };
    for (const [name, value] of Object.entries(fields)) form.append(name, String(value));
    for (let i = 0; i < 3; i += 1) form.append("photos", new Blob([new Uint8Array(photo)]), "photo.jpg");
    const res = await fetch(`${site}/api/items`, { method: "POST", headers: { Cookie: cookie }, body: form });
    return `${res.status} after ${((Date.now() - start) / 1000).toFixed(1)} s`;
  }),
);
console.log((await posts).join("\n"));
// The container itself remembers its highest memory use, so no peak is missed.
const peak = Number(execSync(`docker exec ${container} cat /sys/fs/cgroup/memory.peak`, { encoding: "utf8" })) / 1048576;
console.log(`Highest: ${peak.toFixed(0)} MB (this includes files the system keeps in memory and can drop)`);
console.log(`After: ${memory().toFixed(0)} MB`);
