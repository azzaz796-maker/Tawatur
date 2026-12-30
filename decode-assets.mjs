// Restores binary assets (images, icons, showreel video) that are stored in this
// repository as base64 text under encoded-assets/, because the available commit
// tool can only write text files. Large files are split into .b64.partNN pieces.
// Runs as part of the Netlify build.
import fs from "node:fs";
import path from "node:path";
const root = "encoded-assets";
let count = 0;
const parts = new Map();
function restore(target, b64) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.from(b64, "base64"));
  count++;
}
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(p); continue; }
    const m = p.match(/^(.*\.b64)\.part(\d+)$/);
    if (m) {
      if (!parts.has(m[1])) parts.set(m[1], []);
      parts.get(m[1]).push(p);
      continue;
    }
    if (!p.endsWith(".b64")) continue;
    restore(path.relative(root, p).slice(0, -4), fs.readFileSync(p, "utf8"));
  }
}
if (fs.existsSync(root)) walk(root);
for (const [base, list] of parts) {
  list.sort();
  const joined = list.map((p) => fs.readFileSync(p, "utf8")).join("");
  restore(path.relative(root, base).slice(0, -4), joined);
}
console.log(`decode-assets: restored ${count} binary files`);
if (count === 0) { console.error("decode-assets: no encoded assets found"); process.exit(1); }
