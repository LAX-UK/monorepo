import assert from "node:assert/strict";
import test from "node:test";
import { HOME_STATES } from "./budget.mjs";
import { planHomeState } from "./state-plan.mjs";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const now = new Date("2026-11-24T12:00:00.000Z");
const ids = ["a", "b", "c", "d", "e"];

/** The state the plan resolves to, by the same priority and windows as resolveHomeState. */
function resolve(plan) {
  const nowMs = now.getTime();
  const age = (s) => nowMs - s.endTime.getTime();
  const ended = plan.filter((s) => s.status === "ended");
  if (plan.some((s) => s.status === "active")) return "live";
  if (ended.some((s) => age(s) <= 72 * HOUR_MS)) return "justEnded";
  if (plan.some((s) => s.status === "scheduled" && s.startTime.getTime() - nowMs <= 60 * DAY_MS)) {
    return "upcoming";
  }
  if (ended.some((s) => age(s) <= 90 * DAY_MS)) return "recentResults";
  return "betweenSeasons";
}

for (const state of HOME_STATES) {
  test(`plan for ${state} resolves to ${state}`, () => {
    assert.equal(resolve(planHomeState(state, ids, now)), state);
  });

  test(`plan for ${state} keeps every sale's dates in order`, () => {
    for (const sale of planHomeState(state, ids, now)) {
      assert.ok(sale.startTime < sale.endTime, `${sale.id} starts before it ends`);
    }
  });
}

test("a single sale still resolves to the requested state", () => {
  for (const state of ["live", "justEnded", "recentResults", "betweenSeasons"]) {
    assert.equal(resolve(planHomeState(state, ["only"], now)), state);
  }
});

test("only the live plan has an active sale, and betweenSeasons keeps results in the band", () => {
  assert.equal(
    planHomeState("justEnded", ids, now).some((s) => s.status === "active"),
    false,
  );
  const band = planHomeState("betweenSeasons", ids, now);
  assert.ok(band.every((s) => now - s.endTime <= 365 * DAY_MS));
});

test("an unknown state is refused", () => {
  assert.throws(() => planHomeState("nope", ids, now), /Unknown home state/);
});
