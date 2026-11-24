import assert from "node:assert/strict";
import test from "node:test";
import { measureStates } from "./measure-states.mjs";

const profiles = ["mobile", "desktop"];
const log = () => {};

test("a state that cannot be reached does not hide the states after it", async () => {
  const measured = [];
  const failures = await measureStates({
    states: ["live", "justEnded", "upcoming"],
    profiles,
    switchTo: async (state) => {
      if (state === "justEnded") throw new Error("timed out");
    },
    measure: (state, profile) => {
      measured.push(`${state}/${profile}`);
      return true;
    },
    log,
  });
  assert.deepEqual(measured, [
    "live/mobile",
    "live/desktop",
    "upcoming/mobile",
    "upcoming/desktop",
  ]);
  assert.deepEqual(failures, ["justEnded: did not reach state (timed out)"]);
});

test("a database error while switching is reported the same way", async () => {
  const failures = await measureStates({
    states: ["live", "upcoming"],
    profiles,
    switchTo: async () => {
      throw new Error("connection refused");
    },
    measure: () => assert.fail("nothing is measured"),
    log,
  });
  assert.equal(failures.length, 2);
});

test("over-budget and unreachable are told apart", async () => {
  const failures = await measureStates({
    states: ["live", "upcoming"],
    profiles,
    switchTo: async (state) => {
      if (state === "upcoming") throw new Error("no section");
    },
    measure: (_state, profile) => profile !== "mobile",
    log,
  });
  assert.deepEqual(failures, [
    "live/mobile: over the speed budget",
    "upcoming: did not reach state (no section)",
  ]);
});

test("every state inside the budget is a clean run", async () => {
  const failures = await measureStates({
    states: ["live"],
    profiles,
    switchTo: async () => {},
    measure: () => true,
    log,
  });
  assert.deepEqual(failures, []);
});
