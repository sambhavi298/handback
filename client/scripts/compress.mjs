// Runs after the build. Makes a Brotli copy of each text file once, at the strongest setting,
// so the server never spends time compressing them.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";

const folder = "dist/assets/";
for (const name of readdirSync(folder).filter((file) => /\.(js|css)$/.test(file))) {
  const original = readFileSync(folder + name);
  const small = brotliCompressSync(original);
  writeFileSync(`${folder}${name}.br`, small);
  console.log(`${name}: ${(original.length / 1024).toFixed(0)} kB -> ${(small.length / 1024).toFixed(0)} kB`);
}
