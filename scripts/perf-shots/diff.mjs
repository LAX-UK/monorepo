#!/usr/bin/env node
/**
 * Compares the "before" and "after" screenshots of every app, pixel by pixel.
 * Usage: node diff.mjs <downloaded-artifacts-dir> <out-dir> <node-modules-with-pixelmatch-and-pngjs>
 *
 * Each app was shot three times: before1, after, before2. before1 against before2 is the harness
 * noise (same build, two server starts); before against after is the change under test. A pixel
 * counts only when it differs by more than pixelmatch's 0.1 colour threshold, and antialiased edge
 * pixels are left out. An image is listed when either before-vs-after comparison has any such
 * pixel, a size mismatch is always listed.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [inDir, outDir, toolsDir] = process.argv.slice(2);
if (!inDir || !outDir || !toolsDir) {
  console.error("usage: diff.mjs <in> <out> <tools>");
  process.exit(2);
}
const require = createRequire(path.join(toolsDir, "x.js"));
const pixelmatch = require("pixelmatch");
const { PNG } = require("pngjs");

const APPS = ["shop", "art", "account", "shop-admin"];
const read = (file) => PNG.sync.read(fs.readFileSync(file));

/** Differing pixels (antialiasing excluded) or a size mismatch. */
function compare(a, b, diffFile) {
  if (a.width !== b.width || a.height !== b.height) {
    return { mismatch: `${a.width}x${a.height} vs ${b.width}x${b.height}`, pixels: -1 };
  }
  const diff = new PNG({ width: a.width, height: a.height });
  const pixels = pixelmatch(a.data, b.data, diff.data, a.width, a.height, {
    threshold: 0.1,
    includeAA: false,
  });
  if (pixels > 0 && diffFile) {
    fs.mkdirSync(path.dirname(diffFile), { recursive: true });
    fs.writeFileSync(diffFile, PNG.sync.write(diff));
  }
  return { pixels, ratio: pixels / (a.width * a.height) };
}

function findShots(app) {
  // Artifacts download to <in>/perf-shots-<app>/shots/<app>/<label>
  const base = path.join(inDir, `perf-shots-${app}`, "shots", app);
  return fs.existsSync(base) ? base : null;
}

const lines = [];
const flagged = [];
const harness = [];
let compared = 0;
for (const app of APPS) {
  const base = findShots(app);
  if (!base) {
    lines.push(`| ${app} | (no screenshots found) | | | |`);
    harness.push(`${app}: no screenshots`);
    continue;
  }
  const names = fs
    .readdirSync(path.join(base, "before1"))
    .filter((name) => name.endsWith(".png"))
    .sort();
  for (const name of names) {
    const files = ["before1", "before2", "after"].map((label) => path.join(base, label, name));
    if (files.some((file) => !fs.existsSync(file))) {
      harness.push(`${app}/${name}: missing in a run`);
      continue;
    }
    const [b1, b2, af] = files.map(read);
    const out = (kind) =>
      path.join(outDir, "diffs", app, `${name.replace(".png", "")}-${kind}.png`);
    const noise = compare(b1, b2, out("noise"));
    const c1 = compare(b1, af, out("before1-vs-after"));
    const c2 = compare(b2, af, out("before2-vs-after"));
    compared += 1;
    const cell = (r) => (r.mismatch ? `SIZE ${r.mismatch}` : String(r.pixels));
    const row = `| ${app} | ${name} | ${cell(noise)} | ${cell(c1)} | ${cell(c2)} |`;
    lines.push(row);
    if (c1.pixels !== 0 || c2.pixels !== 0) flagged.push({ app, name, noise, c1, c2 });
    if (noise.pixels !== 0)
      harness.push(`${app}/${name}: before1 vs before2 differ (${cell(noise)})`);
  }
}

const summary = [
  `# Before vs after screenshots (${compared} images)`,
  "",
  `Images with a before-vs-after difference: **${flagged.length}**. Images where the harness itself is noisy (before1 vs before2): **${harness.length}**.`,
  "",
  "| app | image | noise (before1 vs before2) | before1 vs after | before2 vs after |",
  "| --- | --- | ---: | ---: | ---: |",
  ...lines,
  "",
  "## Flagged",
  ...(flagged.length
    ? flagged.map(
        (f) =>
          `- ${f.app}/${f.name}: noise ${f.noise.mismatch ?? f.noise.pixels}, vs after ${f.c1.mismatch ?? f.c1.pixels} / ${f.c2.mismatch ?? f.c2.pixels}`,
      )
    : ["- none"]),
  "",
  "## Harness notes",
  ...(harness.length ? harness.map((h) => `- ${h}`) : ["- none"]),
  "",
].join("\n");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "summary.md"), summary);
console.log(summary);
process.exit(flagged.length || harness.length ? 1 : 0);
