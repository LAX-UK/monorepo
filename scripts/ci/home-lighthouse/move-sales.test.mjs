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

test("a move changes sale status and dates only; pictures are set once, before the stack starts", async () => {
  const client = fakeClient(["a", "b"]);
  await moveSalesTo(client, "live", now);
  const updates = client.queries.filter(({ text }) => text.startsWith("update"));
  assert.equal(updates.length, 2);
  for (const { text } of updates) {
    assert.match(text, /^update sale set status = \$2, start_time = \$3, end_time = \$4 where/);
    assert.doesNotMatch(text, /images/);
  }
});

test("a failed update rolls the whole move back", async () => {
  const client = fakeClient(["a"], { failOn: "update sale" });
  await assert.rejects(moveSalesTo(client, "live", now), /boom/);
  assert.equal(client.queries.at(-1).text, "rollback");
});
