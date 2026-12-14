/**
 * Puts the seeded sales into one of the five home states by moving their status and dates.
 * The home state is derived from the sales alone (`resolveHomeState`, packages/domain), so the
 * seed data stays as it is and only the clock around it changes. Pure: `now` is supplied.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const ended = (ageMs) => ({
  status: "ended",
  startOffsetMs: -ageMs - 7 * DAY_MS,
  endOffsetMs: -ageMs,
});
const active = () => ({ status: "active", startOffsetMs: -2 * DAY_MS, endOffsetMs: 10 * DAY_MS });
const scheduled = (slot) => ({
  status: "scheduled",
  startOffsetMs: (3 + slot) * DAY_MS,
  endOffsetMs: (10 + slot) * DAY_MS,
});

/**
 * Each state's sale for a position in the list; positions past the table take `rest`.
 * Windows are HOME_STATE_WINDOWS: just ended 72h, upcoming 60 days, recent results 90 days,
 * results band 365 days.
 */
const STATE_SLOTS = {
  live: { lead: [active(), ended(30 * DAY_MS)], rest: scheduled },
  justEnded: { lead: [ended(24 * HOUR_MS), ended(30 * DAY_MS)], rest: scheduled },
  upcoming: { lead: [scheduled(0), ended(120 * DAY_MS)], rest: scheduled },
  recentResults: {
    lead: [ended(20 * DAY_MS), ended(60 * DAY_MS)],
    rest: () => ended(200 * DAY_MS),
  },
  betweenSeasons: {
    lead: [ended(200 * DAY_MS), ended(250 * DAY_MS)],
    rest: () => ended(300 * DAY_MS),
  },
};

/** What each sale, in the order given, becomes for `state`: status and absolute dates. */
export function planHomeState(state, saleIds, now) {
  const slots = STATE_SLOTS[state];
  if (!slots) throw new Error(`Unknown home state: ${state}`);
  const nowMs = now.getTime();
  return saleIds.map((id, index) => {
    const spec = slots.lead[index] ?? slots.rest(index - slots.lead.length);
    return {
      id,
      status: spec.status,
      startTime: new Date(nowMs + spec.startOffsetMs),
      endTime: new Date(nowMs + spec.endOffsetMs),
    };
  });
}

/**
 * The status a moved sale's lots take so they match their sale: a coming sale's lots are open to
 * preview (`scheduled`), an ended sale's are `ended`. An active sale's lots keep the seed's own
 * statuses, which carry their close times. Withdrawn, voided and draft lots are never moved.
 */
const LOT_STATUS_BY_SALE_STATUS = { scheduled: "scheduled", ended: "ended" };

export function lotStatusFor(saleStatus) {
  return LOT_STATUS_BY_SALE_STATUS[saleStatus] ?? null;
}
