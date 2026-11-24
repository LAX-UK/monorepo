/**
 * The speed budget for the Bid homepage (docs/design/bid-home-ux.md, H14) and the states and
 * profiles it is measured in. One table, so the limits and the exceptions are read in one place.
 */

export const HOME_STATES = ["live", "justEnded", "upcoming", "recentResults", "betweenSeasons"];

export const PROFILES = ["mobile", "desktop"];

/** Largest contentful paint (ms), cumulative layout shift (score) and total blocking time (ms). */
export const BUDGET = {
  "largest-contentful-paint": 2000,
  "cumulative-layout-shift": 0.05,
  "total-blocking-time": 200,
};

/**
 * A state that misses the budget is listed here with the profile and the reason, never with a
 * looser limit: its assertions then warn instead of fail, so the gap stays visible in every run.
 * Remove the entry when the page is fast enough. Keyed by `${state}:${profile}`.
 */
export const REPORT_ONLY = {};

export function assertionLevel(state, profile) {
  return Object.hasOwn(REPORT_ONLY, `${state}:${profile}`) ? "warn" : "error";
}

/** The lhci assertions for one state and profile, on the median of the runs. */
export function assertionsFor(state, profile) {
  const level = assertionLevel(state, profile);
  return Object.fromEntries(
    Object.entries(BUDGET).map(([audit, maxNumericValue]) => [
      audit,
      [level, { maxNumericValue, aggregationMethod: "median-run" }],
    ]),
  );
}
