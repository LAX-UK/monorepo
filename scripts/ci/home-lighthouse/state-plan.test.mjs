import assert from "node:assert/strict";
import test from "node:test";
import { HOME_STATE_WINDOWS, resolveHomeState } from "../../../packages/domain/dist/index.js";
import { HOME_STATES } from "./budget.mjs";
import { lotStatusFor, planHomeState } from "./state-plan.mjs";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const now = new Date("2026-11-24T12:00:00.000Z");
const ids = ["a", "b", "c", "d", "e"];
const saleCounts = [1, 2, 3, 12, 24];

/** The state the page resolves to for the plan, by the real resolver (packages/domain). */
function resolve(plan) {
  return resolveHomeState({ now, sales: plan }).state;
}

for (const state of HOME_STATES) {
  test(`plan for ${state} resolves to ${state}`, () => {
    assert.equal(resolve(planHomeState(state, ids, now)), state);
  });

  test(`plan for ${state} resolves to ${state} for ${saleCounts.join(", ")} sales`, () => {
    for (const count of saleCounts) {
      const saleIds = Array.from({ length: count }, (_, i) => `sale-${i}`);
      assert.equal(resolve(planHomeState(state, saleIds, now)), state, `${count} sales`);
    }
  });

  test(`plan for ${state} keeps every sale's dates in order`, () => {
    for (const sale of planHomeState(state, ids, now)) {
      assert.ok(sale.startTime < sale.endTime, `${sale.id} starts before it ends`);
    }
  });
}

test("a single sale still resolves to the requested state", () => {
  for (const state of HOME_STATES) {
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

test("the plan follows the real windows: a sale just inside justEndedHours still resolves justEnded", () => {
  const nowMs = now.getTime();
  const sale = (hoursAgo) => ({
    id: "x",
    status: "ended",
    startTime: new Date(nowMs - (hoursAgo + 24) * HOUR_MS),
    endTime: new Date(nowMs - hoursAgo * HOUR_MS),
  });
  assert.equal(
    resolveHomeState({ now, sales: [sale(HOME_STATE_WINDOWS.justEndedHours - 1)] }).state,
    "justEnded",
  );
  assert.notEqual(
    resolveHomeState({ now, sales: [sale(HOME_STATE_WINDOWS.justEndedHours + 1)] }).state,
    "justEnded",
  );
  // The plan's justEnded lead (24h) must stay inside the real window.
  assert.ok(24 <= HOME_STATE_WINDOWS.justEndedHours);
});

test("an unknown state is refused", () => {
  assert.throws(() => planHomeState("nope", ids, now), /Unknown home state/);
});

test("lots follow their sale: coming lots are scheduled, ended lots ended, an active sale keeps its own", () => {
  assert.equal(lotStatusFor("scheduled"), "scheduled");
  assert.equal(lotStatusFor("ended"), "ended");
  assert.equal(lotStatusFor("active"), null);
});
