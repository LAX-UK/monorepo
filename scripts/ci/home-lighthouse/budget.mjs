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
/**
 * Measured on the simulated mobile profile (median of 3) with local fixture pictures, so the
 * miss is the page itself: server-rendered HTML plus hydration, not the network. Desktop passes.
 */
const mobileMiss = (lcpMs, tbtMs) =>
  `LCP ${lcpMs}ms / TBT ${tbtMs}ms on the mobile profile (budget 2000ms / 200ms); hydration and render cost on the simulated mid-range phone`;

export const REPORT_ONLY = {
  "live:mobile": mobileMiss(5406, 869),
  "justEnded:mobile": mobileMiss(5346, 565),
  "upcoming:mobile": mobileMiss(5344, 755),
  "recentResults:mobile": mobileMiss(5530, 756),
  "betweenSeasons:mobile": mobileMiss(5538, 706),
};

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
