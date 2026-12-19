import assert from "node:assert/strict";
import { test } from "node:test";
import { BLACK_HOLE, probe, renderProbe } from "./postmark-probe.mjs";

const noWait = async () => {};

function fakeCall({
  sendStatus = 200,
  sendJson = { MessageID: "m-1", ErrorCode: 0 },
  byId = true,
  inList = true,
}) {
  const calls = [];
  const call = async (method, path, options = {}) => {
    calls.push({ method, path, body: options.body });
    if (path === "/server") return { status: 200, json: { Name: "LAX BID TEST" } };
    if (path === "/email") return { status: sendStatus, json: sendJson };
    if (path.startsWith("/messages/outbound/"))
      return { status: byId ? 200 : 422, json: byId ? {} : { ErrorCode: 701 } };
    if (path === "/messages/outbound")
      return { status: 200, json: { Messages: inList ? [{ MessageID: "m-1" }] : [] } };
    throw new Error(`unexpected ${path}`);
  };
  return { call, calls };
}

test("probe sends only to the black-hole address and reports both lookups found", async () => {
  const { call, calls } = fakeCall({});
  const result = await probe(call, { from: "Test <no-reply@example.test>", wait: noWait });
  assert.deepEqual(result, {
    ok: true,
    serverName: "LAX BID TEST",
    step: "lookup",
    id: "m-1",
    byId: true,
    inList: true,
  });
  const send = calls.find((c) => c.path === "/email");
  assert.equal(send.body.To, BLACK_HOLE);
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
