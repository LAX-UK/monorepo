import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FINGERPRINT_LENGTH,
  PAGE_SIZE,
  collect,
  createPostmarkClient,
  formatLondon,
  maskAddress,
  maskText,
  parseInputs,
  renderReport,
  resultFor,
  tokenFingerprint,
  unavailableResult,
} from "./postmark-delivery-report.mjs";

test("maskAddress keeps only the domain", () => {
  assert.equal(maskAddress("Someone.Else@Gmail.com"), "•••@gmail.com");
  assert.equal(maskAddress("not-an-address"), "•••");
  assert.equal(maskAddress(undefined), "•••");
});

test("maskText hides addresses, table pipes and long text", () => {
  assert.equal(maskText("550 user a.b@example.org | unknown"), "550 user •••@example.org unknown");
  assert.equal(maskText("x".repeat(200), 10), `${"x".repeat(9)}…`);
});

test("formatLondon uses the house date style in London time", () => {
  assert.equal(formatLondon("2026-12-18T00:58:22Z"), "Fri 18 Dec, 00:58 GMT");
  assert.equal(formatLondon("2026-07-01T12:05:00Z"), "Wed 1 Jul, 13:05 BST");
  assert.equal(formatLondon("nope"), "unknown time");
});

test("parseInputs accepts the offered windows and a reference", () => {
  assert.deepEqual(parseInputs({ HOURS: "24", REFERENCE: " e-1032 " }), {
    hours: 24,
    reference: "E-1032",
  });
  assert.deepEqual(parseInputs({ HOURS: "6", REFERENCE: "" }), { hours: 6, reference: null });
  assert.throws(() => parseInputs({ HOURS: "5" }), /HOURS/);
  assert.throws(() => parseInputs({ HOURS: "24", REFERENCE: "someone@gmail.com" }), /REFERENCE/);
});

const message = (over = {}) => ({
  MessageID: "m1",
  Recipients: ["person@gmail.com"],
  ReceivedAt: "2026-12-18T00:58:22Z",
  Status: "Sent",
  Subject: "We have your enquiry (E-1032)",
  ...over,
});

test("resultFor reads Postmark events in order of what matters", () => {
  const none = new Set();
  assert.equal(resultFor(message(), [{ Type: "Delivered" }], none).label, "Delivered");
  assert.equal(
    resultFor(message(), [{ Type: "Delivered" }, { Type: "Opened" }], none).label,
    "Delivered · opened",
  );
  const bounce = resultFor(
    message(),
    [
      { Type: "Delivered" },
      {
        Type: "Bounced",
        Details: { Type: "HardBounce", Summary: "No such user person@gmail.com" },
      },
    ],
    none,
  );
  assert.equal(bounce.label, "Bounced");
  assert.equal(bounce.tone, "bad");
  assert.ok(!bounce.detail.includes("person@"));
  assert.equal(
    resultFor(message(), [], new Set(["person@gmail.com"])).label,
    "Sent · address now suppressed",
  );
  assert.equal(resultFor(message({ Status: "Queued" }), [], none).label, "Queued");
  assert.equal(resultFor(message(), [], none).tone, "wait");
});

function fakePostmark({ messages = [], events = {}, suppressed = [] } = {}) {
  const calls = [];
  const get = async (path, query = {}) => {
    calls.push({ path, query });
    if (path === "/server") return { Name: "LAX BID TEST", DeliveryType: "Live" };
    if (path.endsWith("/suppressions/dump")) {
      return {
        Suppressions: path.includes("outbound")
          ? suppressed.map((EmailAddress) => ({ EmailAddress }))
          : [],
      };
    }
    if (path === "/messages/outbound") {
      const list = query.messagestream === "outbound" ? messages : [];
      const filtered = query.subject ? list.filter((m) => m.Subject.includes(query.subject)) : list;
      return { Messages: filtered.slice(0, query.count) };
    }
    if (path.startsWith("/bounces/")) return { Type: "HardBounce" };
    const id = decodeURIComponent(path.split("/")[3]);
    return { MessageEvents: events[id] ?? [] };
  };
  return { get, calls };
}

test("collect builds masked rows for the window and finds a reference", async () => {
  const { get } = fakePostmark({
    messages: [
      message({ MessageID: "new" }),
      message({
        MessageID: "old",
        ReceivedAt: "2026-12-10T00:00:00Z",
        Subject: "We have your enquiry (E-1000)",
      }),
    ],
    events: { new: [{ Type: "Delivered" }] },
  });
  const model = await collect(get, {
    hours: 24,
    reference: "E-1000",
    now: new Date("2026-12-18T01:00:00Z"),
  });
  assert.equal(model.serverName, "LAX BID TEST");
  assert.equal(model.deliveryType, "Live");
  assert.equal(model.rows.length, 1);
  assert.equal(model.rows[0].to, "•••@gmail.com");
  assert.equal(model.rows[0].result.label, "Delivered");
  assert.equal(model.referenceMatches.length, 1, "found outside the window");
  assert.equal(model.referenceMatches[0].id, "old");
  assert.deepEqual(model.truncated, []);
});

test("collect says when the newest page did not cover the whole window", async () => {
  const many = Array.from({ length: PAGE_SIZE }, (_, i) => message({ MessageID: `m${i}` }));
  const { get } = fakePostmark({ messages: many });
  const model = await collect(get, {
    hours: 72,
    reference: null,
    now: new Date("2026-12-18T01:00:00Z"),
  });
  assert.deepEqual(model.truncated, ["outbound"]);
});

test("renderReport never prints a subject or a full address", async () => {
  const { get } = fakePostmark({ messages: [message()], suppressed: ["person@gmail.com"] });
  const model = await collect(get, {
    hours: 24,
    reference: "E-1032",
    now: new Date("2026-12-18T01:00:00Z"),
  });
  const report = renderReport({ environment: "test", hours: 24, reference: "E-1032", ...model });
  assert.ok(!report.includes("We have your enquiry"));
  assert.ok(!report.includes("person@"));
  assert.match(report, /⚠️ 0 of 1 delivered · 1 not delivered\./);
  assert.match(report, /### E-1032/);
  assert.match(
    report,
    /Sent · address now suppressed\*\* to •••@gmail.com on Fri 18 Dec, 00:58 GMT/,
  );
});

test("renderReport explains an empty window and a missing reference", () => {
  const report = renderReport({
    environment: "test",
    serverName: "LAX BID TEST",
    hours: 1,
    reference: "E-9",
    rows: [],
    referenceMatches: [],
    truncated: [],
  });
  assert.match(report, /last 1 hour ·/);
  assert.match(report, /No emails were sent in this window/);
  assert.match(report, /Postmark has no email for E-9/);
  assert.ok(!report.includes("### Emails"));
});

test("renderReport leads with a clean verdict when all were delivered", () => {
  const row = {
    id: "a",
    sentAt: "2026-12-18T00:58:22Z",
    to: "•••@gmail.com",
    stream: "outbound",
    result: resultFor(message(), [{ Type: "Delivered" }], new Set()),
  };
  const report = renderReport({
    environment: "test",
    serverName: "S",
    hours: 24,
    reference: null,
    rows: [row],
    referenceMatches: [],
    truncated: [],
  });
  assert.match(report, /> ✅ All 1 delivered\./);
  assert.match(report, /\| Fri 18 Dec, 00:58 GMT \| •••@gmail.com \| outbound \| ✅ Delivered \|/);
});

test("the client sends the token as a header and explains a refused token", async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url: String(url), token: init.headers["X-Postmark-Server-Token"] };
    return new Response(JSON.stringify({ Message: "Bad token" }), { status: 401 });
  };
  const get = createPostmarkClient("tok", fetchImpl);
  await assert.rejects(get("/server"), /401 \(the server token was refused\): Bad token/);
  assert.equal(seen.token, "tok");
  assert.ok(!seen.url.includes("tok"));
});

test("collect looks up the kind of a bounce from its bounce id", async () => {
  const { get } = fakePostmark({
    messages: [message()],
    events: {
      m1: [{ Type: "Bounced", Details: { Summary: "Mailbox unavailable", BounceID: "42" } }],
    },
  });
  const model = await collect(get, {
    hours: 24,
    reference: null,
    now: new Date("2026-12-18T01:00:00Z"),
  });
  assert.equal(model.rows[0].result.detail, "Hard bounce: Mailbox unavailable");
});

test("maskText hides non-ASCII, quoted and dotless addresses too", () => {
  assert.equal(maskText("to josé@gmail.com failed"), "to •••@gmail.com failed");
  assert.equal(maskText('rejected "a b"@x.com'), "rejected •••@x.com");
  assert.equal(maskText("root@localhost said no"), "•••@localhost said no");
});

test("an auto-reply is a delivery, not a bounce", () => {
  const result = resultFor(
    message(),
    [{ Type: "Bounced", Details: { Type: "AutoResponder" } }],
    new Set(),
  );
  assert.equal(result.label, "Delivered · auto-reply");
  assert.equal(result.tone, "ok");
});

test("a reference matches only its own number", async () => {
  const { get } = fakePostmark({
    messages: [message({ MessageID: "a", Subject: "We have your enquiry (E-1032)" })],
  });
  const model = await collect(get, {
    hours: 24,
    reference: "E-10",
    now: new Date("2026-12-18T01:00:00Z"),
  });
  assert.equal(model.referenceMatches.length, 0);
});

test("one failing stream or message does not sink the report", async () => {
  const { get: base } = fakePostmark({
    messages: [message({ MessageID: "bad" }), message({ MessageID: "ok" })],
    events: { ok: [{ Type: "Delivered" }] },
  });
  const get = async (path, query = {}) => {
    if (path === "/messages/outbound" && query.messagestream === "broadcast") {
      throw new Error(
        "Postmark answered 422: The 'broadcast' stream does not exist on server ops@lax.bid",
      );
    }
    if (path.includes("/bad/")) throw new Error("Postmark answered 429: slow down");
    return base(path, query);
  };
  const model = await collect(get, {
    hours: 24,
    reference: null,
    now: new Date("2026-12-18T01:00:00Z"),
  });
  assert.equal(model.rows.length, 2);
  assert.deepEqual(model.rows.map((r) => r.result.label).sort(), [
    "Delivered",
    "Details unavailable",
  ]);
  assert.equal(model.problems.length, 1);
  assert.match(model.problems[0], /^Stream broadcast could not be read: .*•••@lax.bid/);
  const report = renderReport({ environment: "test", hours: 24, reference: null, ...model });
  assert.match(report, /1 of 2 delivered · 1 unknown\./);
  assert.ok(!report.includes("ops@"));
});

test("the one-hour window cannot suggest a shorter window", () => {
  const report = renderReport({
    environment: "test",
    serverName: "S",
    hours: 1,
    reference: null,
    rows: [],
    referenceMatches: [],
    truncated: ["outbound"],
  });
  assert.match(report, /Showing the newest 50 emails on outbound/);
  assert.ok(!report.includes("Pick a shorter window"));
  assert.equal(unavailableResult(new Error("x@y.com timed out")).detail, "•••@y.com timed out");
});

test("tokenFingerprint matches the shared known-answer vector", () => {
  assert.equal(tokenFingerprint("known-answer-token"), "62e8b199");
});

test("tokenFingerprint is FINGERPRINT_LENGTH hex characters and the report shows it without the token", () => {
  const token = "11111111-2222-3333-4444-555555555555";
  const fingerprint = tokenFingerprint(token);
  assert.match(fingerprint, new RegExp(`^[0-9a-f]{${FINGERPRINT_LENGTH}}$`));
  assert.notEqual(fingerprint, tokenFingerprint("another-token"));
  const report = renderReport({
    environment: "test",
    serverName: "LAX BID TEST",
    tokenFingerprint: fingerprint,
    hours: 24,
    reference: null,
    rows: [],
    referenceMatches: [],
    truncated: [],
  });
  assert.ok(report.includes(`Token fingerprint (SHA-256, first 8): \`${fingerprint}\``));
  assert.ok(!report.includes(token));
});

test("renderReport warns when the server is in Sandbox mode", () => {
  const report = renderReport({
    environment: "prod",
    serverName: "S",
    deliveryType: "Sandbox",
    hours: 6,
    reference: null,
    rows: [],
    referenceMatches: [],
    truncated: [],
  });
  assert.match(report, /\*\*Sandbox\*\* mode: Postmark accepts every email and delivers none/);
});

test("renderReport names a Live server's delivery mode and omits an unknown one", () => {
  const base = {
    environment: "prod",
    serverName: "S",
    hours: 6,
    reference: null,
    rows: [],
    referenceMatches: [],
    truncated: [],
  };
  assert.match(renderReport({ ...base, deliveryType: "Live" }), /Delivery mode: \*\*Live\*\*/);
  const unknown = renderReport(base);
  assert.ok(!unknown.includes("Delivery mode"));
  assert.ok(!unknown.includes("Sandbox"));
});
