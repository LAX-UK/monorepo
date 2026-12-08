import assert from "node:assert/strict";
import test from "node:test";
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

test("a move changes sale status and dates, and lot status; pictures are set once, before the stack starts", async () => {
  const client = fakeClient(["a", "b"]);
  await moveSalesTo(client, "live", now);
  const updates = client.queries.filter(({ text }) => text.startsWith("update"));
  const sales = updates.filter(({ text }) => text.startsWith("update sale"));
  assert.equal(sales.length, 2);
  for (const { text } of sales) {
    assert.match(text, /^update sale set status = \$2, start_time = \$3, end_time = \$4 where/);
  }
  for (const { text } of updates) assert.doesNotMatch(text, /images/);
});

test("a coming sale's lots become scheduled and an ended sale's ended; withdrawn, voided and draft stay", async () => {
  const coming = fakeClient(["a", "b", "c"]);
  await moveSalesTo(coming, "upcoming", now);
  // upcoming: the first sale is coming, the second ended long ago, the rest are coming.
  const lots = coming.queries.filter(({ text }) => text.startsWith("update lot"));
  assert.deepEqual(
    lots.map(({ params }) => params),
    [
      ["a", "scheduled"],
      ["b", "ended"],
      ["c", "scheduled"],
    ],
  );
  for (const { text } of lots) {
    assert.match(text, /status not in \('draft', 'cancelled', 'voided'\)/);
  }
});

test("an active sale's lots keep the seed's statuses, which carry their close times", async () => {
  const client = fakeClient(["a"]);
  await moveSalesTo(client, "live", now);
  assert.equal(client.queries.filter(({ text }) => text.startsWith("update lot")).length, 0);
});

test("a failed update rolls the whole move back", async () => {
  const client = fakeClient(["a"], { failOn: "update sale" });
  await assert.rejects(moveSalesTo(client, "live", now), /boom/);
  assert.equal(client.queries.at(-1).text, "rollback");
});
