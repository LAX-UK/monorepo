import assert from "node:assert/strict";
import test from "node:test";
import { driftFrom, homeStateIn, waitForState, watchState } from "./wait-for-state.mjs";

const page = (state) => ({ ok: true, text: async () => `<div data-home-state="${state}">` });
const opts = { baseUrl: "http://x", timeoutMs: 50, pollMs: 0, wait: async () => {} };

test("returns once the page names the state", async () => {
  const seen = [page("live"), page("live"), page("justEnded")];
  await waitForState("justEnded", {
    ...opts,
    fetchImpl: async () => seen.shift() ?? page("justEnded"),
  });
});

test("times out with the state named when the page never shows it", async () => {
  await assert.rejects(
    waitForState("upcoming", { ...opts, fetchImpl: async () => page("live") }),
    /did not show the upcoming state/,
  );
});

test("a page that fails to load counts as not there yet", async () => {
  await assert.rejects(
    waitForState("live", { ...opts, fetchImpl: async () => Promise.reject(new Error("down")) }),
    /did not show the live state/,
  );
});

test("the state is read from the sections wrapper, or none without it", () => {
  assert.equal(
    homeStateIn('<main><div class="x" data-home-state="recentResults">'),
    "recentResults",
  );
  assert.equal(homeStateIn("<main></main>"), "none");
});

test("the watcher records every reading until stopped, and drift names the ones that differ", async () => {
  const pages = [page("justEnded"), page("justEnded"), page("live")];
  let release;
  const done = new Promise((resolve) => {
    release = resolve;
  });
  const watcher = watchState({
    baseUrl: "http://x",
    pollMs: 0,
    fetchImpl: async () => {
      const next = pages.shift();
      if (pages.length === 0) release();
      return next ?? page("live");
    },
    wait: async () => {},
  });
  await done;
  const readings = await watcher.stop();
  assert.deepEqual(
    readings.slice(0, 3).map((reading) => reading.state),
    ["justEnded", "justEnded", "live"],
  );
  const drift = driftFrom("justEnded", readings);
  assert.ok(drift.length >= 1);
  assert.ok(drift.every((reading) => reading.state === "live"));
  assert.deepEqual(driftFrom("justEnded", readings.slice(0, 2)), []);
});

test("a page that fails during the watch is drift, not a pass", async () => {
  const watcher = watchState({
    baseUrl: "http://x",
    pollMs: 0,
    fetchImpl: async () => ({ ok: false, status: 500 }),
    wait: () => new Promise((resolve) => setTimeout(resolve, 1)),
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const readings = await watcher.stop();
  assert.equal(driftFrom("live", readings)[0].state, "HTTP 500");
});
