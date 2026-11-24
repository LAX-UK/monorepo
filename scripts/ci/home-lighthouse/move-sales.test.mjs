import assert from "node:assert/strict";
import test from "node:test";
import { FIXTURE_IMAGES, missingFixtures } from "./fixtures.mjs";
import { moveSalesTo } from "./move-sales.mjs";

const now = new Date("2026-11-24T12:00:00.000Z");

function fakeClient(saleIds, { failOn } = {}) {
  const queries = [];
  return {
    queries,
    async query(text, params) {
      queries.push({ text, params });
      if (failOn && text.includes(failOn)) throw new Error("boom");
      return { rows: text.startsWith("select") ? saleIds.map((id) => ({ id })) : [] };
    },
  };
}

test("the move needs no superuser: it never touches session_replication_role", async () => {
  const client = fakeClient(["a", "b", "c"]);
  await moveSalesTo(client, "justEnded", now);
  for (const { text } of client.queries) {
    assert.doesNotMatch(text, /session_replication_role/);
  }
});

test("soft-deleted sales never take a slot", async () => {
  const client = fakeClient(["a"]);
  await moveSalesTo(client, "live", now);
  const select = client.queries.find(({ text }) => text.startsWith("select"));
  assert.match(select.text, /deleted_at is null/);
});

test("sale covers and lot pictures become local fixtures, never remote URLs", async () => {
  const client = fakeClient(["a", "b"]);
  await moveSalesTo(client, "live", now);
  const images = client.queries
    .filter(({ text }) => /cover_images|set images/.test(text))
    .flatMap(({ params }) => params.filter(Array.isArray).flat());
  assert.ok(images.length > 0);
  for (const image of images) {
    assert.ok(FIXTURE_IMAGES.includes(image), `${image} is a fixture`);
    assert.doesNotMatch(image, /^https?:/);
  }
});

test("the fixture files exist in the web app's public folder", () => {
  assert.deepEqual(missingFixtures(), []);
});

test("a failed update rolls the whole move back", async () => {
  const client = fakeClient(["a"], { failOn: "update lot" });
  await assert.rejects(moveSalesTo(client, "live", now), /boom/);
  assert.equal(client.queries.at(-1).text, "rollback");
});
