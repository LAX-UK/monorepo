import { readFileSync } from "node:fs";
import { leafModules, realModulePath } from "./route-bundle-report-rule.mjs";
const set = (f) => {
  const s = new Map();
  for (const chunk of JSON.parse(readFileSync(f, "utf8")))
    for (const leaf of leafModules(chunk)) {
      const p = realModulePath(leaf.path);
      s.set(p, (s.get(p) ?? 0) + 1);
    }
  return s;
};
const a = set(process.argv[2]);
const b = set(process.argv[3]);
const only = (x, y) => [...x.keys()].filter((k) => !y.has(k));
console.log("modules base", a.size, "head", b.size);
console.log("only in base:", only(a, b).length, only(a, b).slice(0, 20));
console.log("only in head:", only(b, a).length, only(b, a).slice(0, 20));
