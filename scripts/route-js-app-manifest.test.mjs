import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { chunkIds, entryDependencies, readAppManifest } from "./route-js-app-manifest.mjs";

const HEAD = '!function(){try{var e="x"}catch(e){}}();';
/** A shared chunk as webpack writes it: the ids it holds, then its modules. */
const shared = (...ids) =>
  `${HEAD}(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[${ids.join(",")}],{1:()=>{}}]);`;
/** An entry as webpack writes it: its own id, its modules, then what it needs before it runs. */
const entry = (id, ...needs) =>
  `${HEAD}(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[${id}],{2:()=>{}},e=>{e.O(0,[${needs.join(",")}],()=>e(e.s=2)),_N_E=e.O()}]);`;

function build(files) {
  const nextDir = mkdtempSync(path.join(tmpdir(), "app-manifest-"));
  for (const [file, code] of Object.entries(files)) {
    const full = path.join(nextDir, "static/chunks", file);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, code);
  }
  return nextDir;
}

const HASH = "0123456789abcdef";

test("an entry is its own file plus the files of the chunk ids it lists", () => {
  const nextDir = build({
    [`1111-${HASH}.js`]: shared(1111),
    [`2222-${HASH}.js`]: shared(2222),
    [`3333-${HASH}.js`]: shared(3333),
    [`app/(marketing)/about/page-${HASH}.js`]: entry(9001, 1111, 2222),
    [`app/layout-${HASH}.js`]: entry(9002, 1111),
  });
  assert.deepEqual(readAppManifest(nextDir), {
    pages: {
      "/(marketing)/about/page": [
        `static/chunks/1111-${HASH}.js`,
        `static/chunks/2222-${HASH}.js`,
        `static/chunks/app/(marketing)/about/page-${HASH}.js`,
      ],
      "/layout": [`static/chunks/1111-${HASH}.js`, `static/chunks/app/layout-${HASH}.js`],
    },
  });
});

test("a chunk that only another route needs, or only a dynamic import loads, is not counted", () => {
  const nextDir = build({
    [`1111-${HASH}.js`]: shared(1111),
    [`4444-${HASH}.js`]: shared(4444), // a dynamic import: no entry lists it
    [`5555-${HASH}.js`]: shared(5555), // needed by the other route only
    [`app/a/page-${HASH}.js`]: entry(9001, 1111),
    [`app/b/page-${HASH}.js`]: entry(9002, 1111, 5555),
  });
  const { pages } = readAppManifest(nextDir);
  assert.deepEqual(pages["/a/page"], [
    `static/chunks/1111-${HASH}.js`,
    `static/chunks/app/a/page-${HASH}.js`,
  ]);
});

test("a chunk that lists ids merged from other chunks is found under its own id", () => {
  const nextDir = build({
    [`7777-${HASH}.js`]: shared(7777),
    // This chunk also registers 7777, but 7777 is the file with that name.
    [`8888-${HASH}.js`]: shared(8888, 7777),
    [`app/a/page-${HASH}.js`]: entry(9001, 7777, 8888),
  });
  assert.deepEqual(readAppManifest(nextDir).pages["/a/page"], [
    `static/chunks/7777-${HASH}.js`,
    `static/chunks/8888-${HASH}.js`,
    `static/chunks/app/a/page-${HASH}.js`,
  ]);
});

test("an id no file holds is skipped, and an entry with no needs is just its file", () => {
  const nextDir = build({
    [`app/a/page-${HASH}.js`]: entry(9001, 4040),
    [`app/b/page-${HASH}.js`]: entry(9002),
  });
  const { pages } = readAppManifest(nextDir);
  assert.deepEqual(pages["/a/page"], [`static/chunks/app/a/page-${HASH}.js`]);
  assert.deepEqual(pages["/b/page"], [`static/chunks/app/b/page-${HASH}.js`]);
});

test("a build with no App Router entries gives null", () => {
  assert.equal(readAppManifest(mkdtempSync(path.join(tmpdir(), "app-manifest-"))), null);
  assert.equal(readAppManifest(build({ [`1111-${HASH}.js`]: shared(1111) })), null);
});

test("a Next 16 build is read from its chunks, not from the page client-reference manifests", () => {
  const nextDir = build({
    [`1111-${HASH}.js`]: shared(1111),
    [`6666-${HASH}.js`]: shared(6666),
    [`app/a/page-${HASH}.js`]: entry(9001, 1111),
  });
  // Next 16 lists every client chunk a route could load here, including 6666; it must not count.
  const dir = path.join(nextDir, "server/app/a");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, "page_client-reference-manifest.js"),
    `globalThis.__RSC_MANIFEST = { "/a/page": { clientModules: { m: { chunks: ["6666", "static/chunks/6666-${HASH}.js"] } } } };`,
  );
  assert.deepEqual(readAppManifest(nextDir).pages["/a/page"], [
    `static/chunks/1111-${HASH}.js`,
    `static/chunks/app/a/page-${HASH}.js`,
  ]);
});

test("chunkIds and entryDependencies read the ends webpack writes", () => {
  assert.deepEqual(chunkIds(shared(12, 34)), [12, 34]);
  assert.deepEqual(chunkIds("console.log(1)"), []);
  assert.deepEqual(entryDependencies(entry(1, 5, 6)), [5, 6]);
  assert.deepEqual(entryDependencies(entry(1)), []);
});
