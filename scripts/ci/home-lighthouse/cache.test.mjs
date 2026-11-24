import assert from "node:assert/strict";
import test from "node:test";
import { HOME_CACHE_TAGS, purgeHomeCache } from "./cache.mjs";

const baseUrl = "http://localhost:3000";

test("the purge posts the home cache tags with the secret header", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { status: 204 };
  };
  await purgeHomeCache({ baseUrl, secret: "s3cret", fetchImpl });
  assert.equal(calls[0].url, `${baseUrl}/api/revalidate`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["x-revalidate-secret"], "s3cret");
  assert.deepEqual(JSON.parse(calls[0].init.body), { tags: HOME_CACHE_TAGS });
});

test("the purge covers the tags the home page reads", () => {
  for (const tag of ["catalogue-home", "catalogue-sales", "catalogue-lots"]) {
    assert.ok(HOME_CACHE_TAGS.includes(tag), tag);
  }
});

test("a refused purge is an error, never a silent wait", async () => {
  const fetchImpl = async () => ({ status: 401 });
  await assert.rejects(purgeHomeCache({ baseUrl, secret: "x", fetchImpl }), /HTTP 401/);
});

test("a missing secret is an error before any request", async () => {
  const fetchImpl = async () => assert.fail("no request without a secret");
  await assert.rejects(purgeHomeCache({ baseUrl, secret: "", fetchImpl }), /WEB_REVALIDATE_SECRET/);
});
