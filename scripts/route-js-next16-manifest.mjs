/**
 * The page routes' start-up scripts for a Next 16 build.
 *
 * Next 16 no longer writes `.next/app-build-manifest.json`, which the route JavaScript budget reads.
 * Each page still has a `page_client-reference-manifest.js` next to its server entry, listing every
 * client module of the route (the page, its layouts and boundaries) with the chunks that hold it.
 * Those chunks are the scripts Next preloads for the page, so their union stands in for the old
 * `pages` entry: the same `{ pages: { "/(group)/route/page": [file, ...] } }` shape, which the
 * rest of the budget reads unchanged. The root main files still come from `build-manifest.json`.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const MANIFEST_SUFFIX = "page_client-reference-manifest.js";

function* manifestFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* manifestFiles(full);
    else if (entry.name === MANIFEST_SUFFIX) yield full;
  }
}

/** The manifest a `page_client-reference-manifest.js` registers, keyed by its route entry. */
function readClientManifest(file) {
  const sandbox = { globalThis: { __RSC_MANIFEST: {} } };
  vm.runInNewContext(readFileSync(file, "utf8"), sandbox);
  return sandbox.globalThis.__RSC_MANIFEST;
}

/** Chunk lists alternate module ids and file paths; only the `.js` paths are scripts. */
function scriptsOf(clientModules) {
  const files = new Set();
  for (const module of Object.values(clientModules ?? {})) {
    for (const chunk of module.chunks ?? []) {
      if (typeof chunk === "string" && chunk.endsWith(".js")) files.add(decodeURIComponent(chunk));
    }
  }
  return [...files].sort();
}

/**
 * `{ pages }` for an app's `.next` directory, or `null` when it has no Next 16 server output.
 * Route keys are the segment paths with their route groups, as the old manifest wrote them.
 */
export function deriveAppManifest(nextDir) {
  const appDir = path.join(nextDir, "server", "app");
  if (!existsSync(appDir)) return null;
  const pages = {};
  for (const file of manifestFiles(appDir)) {
    const registered = readClientManifest(file);
    for (const [routeKey, manifest] of Object.entries(registered)) {
      pages[routeKey] = scriptsOf(manifest.clientModules);
    }
  }
  return Object.keys(pages).length > 0 ? { pages } : null;
}
