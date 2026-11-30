import assert from "node:assert/strict";
import test from "node:test";
import { BUDGET, HOME_STATES, PROFILES, REPORT_ONLY, assertionsFor } from "./budget.mjs";

test("the budget is the one in the spec", () => {
  assert.deepEqual(BUDGET, {
    "largest-contentful-paint": 2000,
    "cumulative-layout-shift": 0.05,
    "total-blocking-time": 200,
  });
});

test("every state and profile fails the run above the budget unless listed report-only", () => {
  for (const state of HOME_STATES) {
    for (const profile of PROFILES) {
      const reportOnly = Object.hasOwn(REPORT_ONLY, `${state}:${profile}`);
      for (const [level, options] of Object.values(assertionsFor(state, profile))) {
        assert.equal(level, reportOnly ? "warn" : "error");
        assert.equal(options.aggregationMethod, "median-run");
      }
    }
  }
});

test("a report-only entry keeps the limits and gives a reason", () => {
  for (const [key, reason] of Object.entries(REPORT_ONLY)) {
    const [state, profile] = key.split(":");
    assert.ok(HOME_STATES.includes(state) && PROFILES.includes(profile), key);
    assert.ok(reason.length > 20, `${key} needs a clear reason`);
    assert.equal(
      assertionsFor(state, profile)["largest-contentful-paint"][1].maxNumericValue,
      2000,
    );
  }
});

test("a report-only entry shows the measured numbers, and desktop is not excused", () => {
  for (const [key, reason] of Object.entries(REPORT_ONLY)) {
    assert.match(reason, /LCP \d+ms \/ TBT \d+ms/, key);
    assert.ok(key.endsWith(":mobile"), `${key} is a mobile exception`);
  }
});
