import { readFileSync } from "node:fs";
// Compares the start-up chunks of chosen routes between two saved Next builds, module by module.
// usage: node diff-chunks.mjs <baseDir> <headDir> <route>...
import { createRequire } from "node:module";
import path from "node:path";
import { startupSet } from "../scripts/route-js-startup-set.mjs";

const require = createRequire(import.meta.url);
const acorn = require(path.resolve("node_modules/next/dist/compiled/acorn/acorn.js"));
const [baseDir, headDir, ...routes] = process.argv.slice(2);
const load = (dir) => ({
  app: JSON.parse(readFileSync(path.join(dir, "app-build-manifest.json"), "utf8")),
  build: JSON.parse(readFileSync(path.join(dir, "build-manifest.json"), "utf8")),
});

/** module id -> source text, for one chunk file. */
function modules(dir, file) {
  const code = readFileSync(path.join(dir, file), "utf8");
  const out = new Map();
  let ast;
  try {
    ast = acorn.parse(code, { ecmaVersion: "latest", sourceType: "script" });
  } catch {
    out.set("<unparsed>", code);
    return out;
  }
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (node.type === "ObjectExpression" && node.properties.length > 0) {
      const all = node.properties.every(
        (p) => p.type === "Property" && p.value && /Function/.test(p.value.type),
      );
      if (all) {
        for (const p of node.properties)
          out.set(String(p.key.value ?? p.key.name), code.slice(p.start, p.end));
        return;
      }
    }
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v.type === "string") visit(v);
    }
  };
  visit(ast);
  return out;
}

function routeModules(side, dir, route) {
  const set = startupSet(side.app, side.build, route);
  const all = new Map();
  for (const file of [...set.frame, ...set.page]) {
    for (const [id, src] of modules(dir, file)) all.set(`${id}`, { src, file });
  }
  return all;
}

const base = load(baseDir);
const head = load(headDir);
for (const route of routes) {
  const a = routeModules(base, baseDir, route);
  const b = routeModules(head, headDir, route);
  console.log(`\n=== ${route}: base modules ${a.size}, head modules ${b.size}`);
  for (const [id, m] of b) {
    if (!a.has(id))
      console.log(
        `  ADDED   ${id} (${m.src.length} chars, ${m.file}): ${m.src.slice(0, 260).replace(/\s+/g, " ")}`,
      );
    else if (a.get(id).src !== m.src) {
      const x = a.get(id).src;
      let i = 0;
      while (i < x.length && x[i] === m.src[i]) i++;
      console.log(
        `  CHANGED ${id} (${x.length} -> ${m.src.length}) at ${i}: base «${x.slice(Math.max(0, i - 40), i + 160)}» head «${m.src.slice(Math.max(0, i - 40), i + 160)}»`,
      );
    }
  }
  for (const [id, m] of a)
    if (!b.has(id))
      console.log(
        `  REMOVED ${id} (${m.src.length} chars): ${m.src.slice(0, 260).replace(/\s+/g, " ")}`,
      );
}
