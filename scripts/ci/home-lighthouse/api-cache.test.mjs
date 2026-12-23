import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { API_CATALOGUE_KEY_PATTERN, dropApiCatalogueCache } from "./api-cache.mjs";

function fakeRedis(pages) {
  const deleted = [];
  return {
    deleted,
    async scan(cursor, ...args) {
      assert.deepEqual(args.slice(0, 2), ["MATCH", "catalogue:*"]);
      return pages[cursor];
    },
    async del(...keys) {
      deleted.push(...keys);
      return keys.length;
    },
  };
}

test("every page of matching keys is deleted", async () => {
  const redis = fakeRedis({
    0: ["7", ["catalogue:sales:limit=24", "catalogue:lots:limit=8"]],
    7: ["0", ["catalogue:sales:limit=3"]],
  });
  assert.equal(await dropApiCatalogueCache(redis), 3);
  assert.deepEqual(redis.deleted, [
    "catalogue:sales:limit=24",
    "catalogue:lots:limit=8",
    "catalogue:sales:limit=3",
  ]);
});

test("an empty page is skipped without a DEL", async () => {
  const redis = fakeRedis({ 0: ["0", []] });
  assert.equal(await dropApiCatalogueCache(redis), 0);
  assert.deepEqual(redis.deleted, []);
});

test("the pattern matches the keys the API's list cache writes", () => {
  const source = readFileSync(
    new URL("../../../apps/api/src/services/cached-catalogue-list.service.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /return `catalogue:\$\{route\}:\$\{normalized\}`;/);
  assert.equal(API_CATALOGUE_KEY_PATTERN, "catalogue:*");
});
