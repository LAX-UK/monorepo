/**
 * The start-up scripts of every App Router entry, read from the client chunks themselves.
 *
 * Next 15 wrote `.next/app-build-manifest.json`: for each entry (`/layout`, `/(group)/route/page`,
 * `/error` ...) the scripts a browser loads for it. Next 16 writes no such file, and its page
 * client-reference manifests list every client chunk a route could ever load (dynamic imports and
 * other routes' shared code included), which over-reads the real start-up set by about 84 KB gzip.
 *
 * Both versions still write what the old manifest was built from. Each entry gets one file under
 * `static/chunks/app/`, named after it (`app/(marketing)/about/page-<hash>.js`), and webpack ends
 * that file with the chunks the entry needs before it can run:
 *
 *     ...},e=>{e.O(0,[53498,63357,65587],()=>e(e.s=49472)),_N_E=e.O()}]);
 *
 * Those numbers are chunk ids, and every other script under `static/chunks/` opens with the ids it
 * is: `(self.webpackChunk_N_E=...).push([[63357],{...`. An entry's start-up scripts are therefore
 * its own file plus the files of its listed ids, the same set the Next 15 manifest held. A script
 * that is only fetched later (a dynamic import) is not listed and not counted. The root main files
 * (`webpack-*.js`, `main-app-*.js` and the framework chunks) still come from `build-manifest.json`.
 *
 * The result has the shape of the old manifest, `{ pages: { "/(group)/route/page": [file, ...] } }`,
 * so the rest of the budget reads it unchanged. On a Next 15 build it equals the old manifest,
 * apart from the `webpack-*.js` runtime that the root main files already carry.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const CHUNKS = "static/chunks";
const ENTRY_DIR = `${CHUNKS}/app/`;
/** Where a chunk's own ids are written: the first `push([[ids],` in the file. */
const HEAD_LENGTH = 4000;
const ENTRY_DEPS = /\.O\(0,\[([\d,]*)\]/;
const HASH_SUFFIX = /-[0-9a-f]{8,}\.js$/;

function* scriptFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* scriptFiles(full);
    else if (entry.name.endsWith(".js")) yield full;
  }
}

/** The ids a chunk file registers, or `[]` when it is not a webpack chunk. */
export function chunkIds(code) {
  const match = /\.push\(\[\[([\d,]+)\]/.exec(code.slice(0, HEAD_LENGTH));
  return match ? match[1].split(",").map(Number) : [];
}

/** The chunk ids an entry file needs to start (the `e.O(0,[...]` call at its end), or `[]`. */
export function entryDependencies(code) {
  const match = ENTRY_DEPS.exec(code.slice(-1500));
  return match?.[1] ? match[1].split(",").map(Number) : [];
}

/**
 * `{ pages }` for an app's `.next` directory, or `null` when it has no App Router entries. Keys are
 * the entry paths with their route groups, as the Next 15 manifest wrote them.
 */
export function readAppManifest(nextDir) {
  const chunksDir = path.join(nextDir, CHUNKS);
  if (!existsSync(path.join(chunksDir, "app"))) return null;
  const byId = new Map();
  const entries = new Map();
  for (const full of scriptFiles(chunksDir)) {
    const file = `${CHUNKS}/${path.relative(chunksDir, full).split(path.sep).join("/")}`;
    const code = readFileSync(full, "utf8");
    if (file.startsWith(ENTRY_DIR)) {
      entries.set(`/${file.slice(ENTRY_DIR.length).replace(HASH_SUFFIX, "")}`, {
        file,
        dependencies: entryDependencies(code),
      });
      continue;
    }
    // A chunk can also list ids it merged in from other chunks; its own id is the one in its name.
    for (const id of chunkIds(code)) {
      if (path.basename(file).startsWith(`${id}-`) || !byId.has(id)) byId.set(id, file);
    }
  }
  const pages = {};
  for (const [key, { file, dependencies }] of entries) {
    const files = new Set([file]);
    for (const id of dependencies) if (byId.has(id)) files.add(byId.get(id));
    pages[key] = [...files].sort();
  }
  return Object.keys(pages).length > 0 ? { pages } : null;
}
