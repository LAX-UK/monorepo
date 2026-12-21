import {
  addCalendarDays,
  addCalendarKeyDays,
  dayKey,
  instantToWallClock,
  startOfDay,
} from "@auction/datetime";
import { HOME_METRICS_TIME_ZONE } from "@auction/validators";

/**
 * Day and hour buckets for the Bid admin home. Every day is a London calendar day (GMT or BST),
 * so a bucket boundary is a London midnight and a day is 23 or 25 hours long when the clocks
 * change. Nothing here reads the server's own zone.
 */

export type HomeRange = { start: Date; end: Date };

/** One bucket of a series: the London days it holds, or the one London hour. */
export type HomeBucket = {
  /** "YYYY-MM-DD" (the day, or the first day of a week) or "YYYY-MM-DDTHH" (an hour). */
  key: string;
  /** The keys the SQL buckets (day or hour) that fall in this bucket. */
  sourceKeys: string[];
  /** The last instant of the bucket, exclusive, capped at now: where a balance is read. */
  readAt: Date;
};

export type HomePeriodWindow = {
  grain: "day" | "week";
  dayKeys: string[];
  /** Instants covering the whole days, from the first London midnight to the next one. */
  range: HomeRange;
  buckets: HomeBucket[];
};

const noonOf = (key: string): Date => new Date(`${key}T12:00:00Z`);

/** The first instant of the London day `key`. */
export function londonDayStart(key: string): Date {
  return startOfDay(noonOf(key), HOME_METRICS_TIME_ZONE);
}

function keysEndingAt(todayKey: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addCalendarKeyDays(todayKey, i - (count - 1)));
}

function buildWindow(dayKeys: string[], grain: "day" | "week", now: Date): HomePeriodWindow {
  const first = dayKeys[0] as string;
  const last = dayKeys[dayKeys.length - 1] as string;
  const range = {
    start: londonDayStart(first),
    end: londonDayStart(addCalendarKeyDays(last, 1)),
  };
  const groups: string[][] = [];
  if (grain === "day") {
    for (const key of dayKeys) groups.push([key]);
  } else {
    // Weeks count back from the last day, so the newest bucket is always a whole week and the
    // oldest holds what is left over.
    for (let end = dayKeys.length; end > 0; end -= 7) {
      groups.unshift(dayKeys.slice(Math.max(0, end - 7), end));
    }
  }
  const buckets = groups.map((g) => {
    const lastKey = g[g.length - 1] as string;
    const closes = londonDayStart(addCalendarKeyDays(lastKey, 1));
    return {
      key: g[0] as string,
      sourceKeys: g,
      readAt: new Date(Math.min(closes.getTime() - 1, now.getTime())),
    };
  });
  return { grain, dayKeys, range, buckets };
}

/** `days` London days ending today, and the same number before them. */
export function buildPeriodWindows(
  days: 7 | 30 | 90,
  now: Date,
): { current: HomePeriodWindow; previous: HomePeriodWindow } {
  const grain = days === 90 ? "week" : "day";
  const today = dayKey(now, HOME_METRICS_TIME_ZONE);
  const all = keysEndingAt(today, days * 2);
  return {
    current: buildWindow(all.slice(days), grain, now),
    previous: buildWindow(all.slice(0, days), grain, now),
  };
}

/**
 * How a flow is dated. A `scheduled` flow is dated by when the thing is due (a lot's closing time,
 * a sale's telephone bookings, a collection booked for today), so today's whole day is already
 * known and is compared with yesterday's whole day. A `happened` flow is dated by when the event
 * occurred (a registration), so it is "today so far" against yesterday up to the same time.
 */
export type FlowTiming = "scheduled" | "happened";

export type TonightWindow = {
  /** Today in London: midnight to midnight if scheduled, midnight to now if happened. */
  range: HomeRange;
  /** Yesterday, matching `range`: the whole day if scheduled, up to the same time if happened. */
  previous: HomeRange;
  /** Hour buckets: 00-23 if scheduled, midnight to the current hour if happened. */
  buckets: HomeBucket[];
};

export function buildTonightWindow(now: Date, timing: FlowTiming): TonightWindow {
  const today = dayKey(now, HOME_METRICS_TIME_ZONE);
  const start = londonDayStart(today);
  const scheduled = timing === "scheduled";
  const hour = scheduled
    ? 23
    : Number(instantToWallClock(now, HOME_METRICS_TIME_ZONE).time.slice(0, 2));
  const buckets = Array.from({ length: hour + 1 }, (_, h) => {
    const key = `${today}T${String(h).padStart(2, "0")}`;
    return { key, sourceKeys: [key], readAt: now };
  });
  return {
    range: { start, end: scheduled ? londonDayStart(addCalendarKeyDays(today, 1)) : now },
    previous: {
      start: londonDayStart(addCalendarKeyDays(today, -1)),
      end: scheduled ? start : addCalendarDays(now, -1, HOME_METRICS_TIME_ZONE),
    },
    buckets,
  };
}

/** The last 30 London days ending today, daily: the window the money pipeline and By sale use. */
export function buildLast30Days(now: Date) {
  const { current, previous } = buildPeriodWindows(30, now);
  return { current, previous };
}

/** The next `count` London days after today, as keys and the span they cover. */
export function nextDays(now: Date, count: number): { keys: string[]; range: HomeRange } {
  const today = dayKey(now, HOME_METRICS_TIME_ZONE);
  const keys = Array.from({ length: count }, (_, i) => addCalendarKeyDays(today, i + 1));
  return {
    keys,
    range: {
      start: londonDayStart(keys[0] as string),
      end: londonDayStart(addCalendarKeyDays(keys[count - 1] as string, 1)),
    },
  };
}

/** The instant `days` London calendar days before `now`, at the same wall-clock time. */
export function daysAgo(now: Date, days: number): Date {
  return addCalendarDays(now, -days, HOME_METRICS_TIME_ZONE);
}

/** The London day `now` falls in: its key ("YYYY-MM-DD") and the span from its midnight to the next. */
export function londonDaySpan(now: Date): { key: string; range: HomeRange } {
  const key = dayKey(now, HOME_METRICS_TIME_ZONE);
  return {
    key,
    range: { start: londonDayStart(key), end: londonDayStart(addCalendarKeyDays(key, 1)) },
  };
}
