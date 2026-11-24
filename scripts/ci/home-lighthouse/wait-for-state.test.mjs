import assert from "node:assert/strict";
import test from "node:test";
import { waitForState } from "./wait-for-state.mjs";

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
