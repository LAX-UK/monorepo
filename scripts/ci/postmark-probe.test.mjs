import assert from "node:assert/strict";
import { test } from "node:test";
import { BLACK_HOLE, probe, renderProbe } from "./postmark-probe.mjs";

const noWait = async () => {};

function fakeCall({
  sendStatus = 200,
  sendJson = { MessageID: "m-1", ErrorCode: 0 },
  byId = true,
  inList = true,
  foundFromAttempt = 1,
  lookupStatus,
  serverStatus = 200,
}) {
  const calls = [];
  let detailCalls = 0;
  const call = async (method, path, options = {}) => {
    calls.push({ method, path, body: options.body });
    if (path === "/server") return { status: serverStatus, json: { Name: "LAX BID TEST" } };
    if (path === "/email") return { status: sendStatus, json: sendJson };
    if (path.startsWith("/messages/outbound/")) {
      detailCalls += 1;
      if (lookupStatus) return { status: lookupStatus, json: {} };
      const found = byId && detailCalls >= foundFromAttempt;
      return { status: found ? 200 : 422, json: found ? {} : { ErrorCode: 701 } };
    }
    if (path === "/messages/outbound")
      return { status: 200, json: { Messages: inList ? [{ MessageID: "m-1" }] : [] } };
    throw new Error(`unexpected ${path}`);
  };
  return { call, calls };
}

test("probe sends once, only to the black-hole address, and reports both lookups found", async () => {
  const { call, calls } = fakeCall({});
  const result = await probe(call, { from: "Test <no-reply@example.test>", wait: noWait });
  assert.equal(result.ok, true);
  assert.equal(result.conclusive, true);
  assert.equal(result.id, "m-1");
  const sends = calls.filter((c) => c.path === "/email");
  assert.equal(sends.length, 1);
  assert.equal(sends[0].body.To, BLACK_HOLE);
  assert.match(renderProbe(result, "abcd1234"), /The lookup tools work/);
});

test("probe flags the lookup tools when Postmark accepted but nothing is found", async () => {
  const { call } = fakeCall({ byId: false, inList: false });
  const result = await probe(call, { from: "x <a@b.test>", wait: noWait });
  assert.equal(result.ok, false);
  assert.equal(result.byId, false);
  assert.match(renderProbe(result, "abcd1234"), /lookup tools are wrong/);
});

test("probe stops at send and reports Postmark's refusal without addresses", async () => {
  const { call } = fakeCall({
    sendStatus: 422,
    sendJson: { ErrorCode: 400, Message: "Sender signature not defined for a@b.test" },
  });
  const result = await probe(call, { from: "x <a@b.test>", wait: noWait });
  assert.equal(result.step, "send");
  const text = renderProbe(result, "abcd1234");
  assert.match(text, /Stopped at send/);
  assert.doesNotMatch(text, /a@b\.test/);
});

test("probe retries until a late lookup finds the message", async () => {
  const { call, calls } = fakeCall({ foundFromAttempt: 3 });
  let waits = 0;
  const result = await probe(call, {
    from: "x <a@b.test>",
    wait: async () => {
      waits += 1;
    },
  });
  assert.equal(result.ok, true);
  assert.equal(waits, 3);
  assert.equal(calls.filter((c) => c.path.startsWith("/messages/outbound/")).length, 3);
});

test("probe gives up after six attempts", async () => {
  const { call } = fakeCall({ byId: false });
  let waits = 0;
  await probe(call, {
    from: "x <a@b.test>",
    wait: async () => {
      waits += 1;
    },
  });
  assert.equal(waits, 6);
});

test("probe calls a rate-limited lookup inconclusive, not a broken tool", async () => {
  const { call } = fakeCall({ lookupStatus: 429, inList: false });
  const result = await probe(call, { from: "x <a@b.test>", wait: noWait });
  assert.equal(result.conclusive, false);
  assert.match(renderProbe(result, "abcd1234"), /Inconclusive/);
});

test("probe stops when the server token is refused", async () => {
  const { call, calls } = fakeCall({ serverStatus: 401 });
  const result = await probe(call, { from: "x <a@b.test>", wait: noWait });
  assert.equal(result.step, "server");
  assert.equal(
    calls.some((c) => c.path === "/email"),
    false,
  );
});

test("a missing sender signature is explained", async () => {
  const { call } = fakeCall({
    sendStatus: 422,
    sendJson: {
      ErrorCode: 400,
      Message: "The 'From' address you supplied is not a Sender Signature on your account.",
    },
  });
  const result = await probe(call, { from: "x <a@b.test>", wait: noWait });
  assert.match(renderProbe(result, "abcd1234"), /sending domain is not set up on this server/);
});

test("an unconfirmed sender signature is not read as a missing domain", async () => {
  const { call } = fakeCall({
    sendStatus: 422,
    sendJson: { ErrorCode: 401, Message: "Sender signature not confirmed." },
  });
  const result = await probe(call, { from: "x <a@b.test>", wait: noWait });
  assert.equal(result.senderMissing, false);
  assert.doesNotMatch(renderProbe(result, "abcd1234"), /not set up on this server/);
});
