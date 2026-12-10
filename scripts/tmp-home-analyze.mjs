import { readFileSync } from "node:fs";
import path from "node:path";
import { leafModules, moduleOwner, realModulePath } from "./route-bundle-report-rule.mjs";
import { startupSet } from "./route-js-startup-set.mjs";

const route = "/(marketing)/(home)/page";
const nextDir = path.join(import.meta.dirname, "..", "apps/web/.next");
const rj = (f) => JSON.parse(readFileSync(path.join(nextDir, f), "utf8"));
const set = startupSet(rj("app-build-manifest.json"), rj("build-manifest.json"), route);
const all = rj("analyze/client.json");
const seen = new Map();
const rows = [];
for (const part of ["frame", "page"]) {
  for (const chunk of all.filter((c) => set[part].includes(c.label))) {
    const ratio = chunk.parsedSize > 0 ? chunk.gzipSize / chunk.parsedSize : 0;
    for (const leaf of leafModules(chunk)) {
      const p = realModulePath(leaf.path);
      const kb = ((leaf.parsedSize ?? 0) * ratio) / 1024;
      seen.set(p, (seen.get(p) ?? 0) + 1);
      rows.push({ part, chunk: chunk.label, p, owner: moduleOwner(leaf.path), kb });
    }
  }
}
const f = (n) => n.toFixed(2).padStart(7);
for (const part of ["frame", "page"]) {
  const r = rows.filter((x) => x.part === part);
  const byOwner = new Map();
  for (const x of r) byOwner.set(x.owner, (byOwner.get(x.owner) ?? 0) + x.kb);
  console.log(`\n== ${part}: owners`);
  for (const [o, kb] of [...byOwner].sort((a, b) => b[1] - a[1]).slice(0, 40))
    console.log(f(kb), o);
  console.log(`\n== ${part}: top 150 modules`);
  for (const x of r.sort((a, b) => b.kb - a.kb).slice(0, 150))
    console.log(
      f(x.kb),
      seen.get(x.p) > 1 ? "DUP" : "   ",
      x.chunk.slice(-30),
      x.p.replace(/^.*node_modules\//, "nm/"),
    );
}
console.log("\n== duplicates (module path, copies, total kb)");
const dup = new Map();
for (const x of rows) if (seen.get(x.p) > 1) dup.set(x.p, (dup.get(x.p) ?? 0) + x.kb);
for (const [p, kb] of [...dup].sort((a, b) => b[1] - a[1]).slice(0, 80))
  console.log(f(kb), seen.get(p), p.replace(/^.*node_modules\//, "nm/"));
