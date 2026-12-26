import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { deriveAppManifest } from "./route-js-next16-manifest.mjs";

function writePage(nextDir, routeDir, key, clientModules) {
  const dir = path.join(nextDir, "server", "app", routeDir);
  mkdirSync(dir, { recursive: true });
  const body = JSON.stringify({ clientModules });
  writeFileSync(
    path.join(dir, "page_client-reference-manifest.js"),
    `globalThis.__RSC_MANIFEST = globalThis.__RSC_MANIFEST || {};\nglobalThis.__RSC_MANIFEST[${JSON.stringify(key)}] = ${body};\n`,
  );
}

test("lists the scripts of each page's client modules, once and decoded", () => {
  const nextDir = mkdtempSync(path.join(tmpdir(), "next16-"));
  writePage(nextDir, "(home)", "/(home)/page", {
    a: { chunks: ["1", "static/chunks/1-a.js", "2", "static/chunks/app/%5Bid%5D/page-b.js"] },
    b: { chunks: ["1", "static/chunks/1-a.js", "static/css/x.css"] },
  });
  assert.deepEqual(deriveAppManifest(nextDir), {
    pages: { "/(home)/page": ["static/chunks/1-a.js", "static/chunks/app/[id]/page-b.js"] },
  });
});

test("is null without Next 16 server output", () => {
  assert.equal(deriveAppManifest(mkdtempSync(path.join(tmpdir(), "next16-"))), null);
});
