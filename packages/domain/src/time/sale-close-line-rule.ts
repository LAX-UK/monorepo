import {
  TIME_LEFT_DATE_BEYOND_MS,
  type TimeLeftTone,
  formatTimeLeft,
  timeLeftBand,
  timeLeftShowsSeconds,
} from "../lot-page/time-left.js";

const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** A date far out is looked at again at least this often. */
const DATE_RECHECK_MS = 6 * HOUR_MS;

/**
 * The rule for a sale's close, free of any date formatting so a client bundle can run it with the
 * date text it was given. `saleCloseLine` is the form every other caller uses.
 */

export type SaleCloseLineInput = {
  /**
   * When the first lot closes. Lots of a timed sale close one after another from this moment, so
   * it is the sale's close as a visitor meets it.
   */
  firstCloseAt: Date;
  now: Date;
  /** The zone the sale quotes its times in, as the date is written. */
  zone: string;
  /** "online", "onsite" or "hybrid". A room or hybrid sale can run in the room. */
  deliveryMode: "online" | "onsite" | "hybrid";
  /** The sale's saleroom session is live or paused: the room is running and its lots stay open. */
  inRoomNow: boolean;
  /** Run on ATG: a date only, never a count, and nothing once it has passed. */
  external: boolean;
  /**
   * Whether the surface redraws itself as time passes. A surface that draws once (a dashboard, a
   * label) sets `false`, so the final hour reads in minutes and never shows a seconds value that
   * would stand still. Default `true`.
   */
  ticking?: boolean;
};

type Base = {
  /** The whole line, ready to print: "Closes in 1 day 15 hours". */
  text: string;
  /** What the line stands for, so a surface chooses its icon without re-deriving the state. */
  icon: "clock" | "room";
  /** The same urgent tone as a lot card in the final hour. The words carry it, not colour alone. */
  urgent: boolean;
  /** Seconds are on screen: the line should be redrawn every second. */
  ticksEverySecond: boolean;
  tone: TimeLeftTone;
};

export type SaleCloseLine =
  /** More than seven days out, or run on ATG: the moment in the sale's zone. */
  | (Base & { kind: "date" })
  /** Within seven days: the time left, with seconds in the final hour. */
  | (Base & { kind: "countdown"; msLeft: number })
  /** An online sale past its first close, with lots still open. */
  | (Base & { kind: "closingNow" })
  /** A room or hybrid sale whose saleroom session is live or paused. */
  | (Base & { kind: "inRoom" });

const CALM = { urgent: false, ticksEverySecond: false, tone: "calm" } as const;

/**
 * What a sale says about when it closes.
 *
 * - Run on ATG: "Lots close from Thu 17 Dec, 18:00 GMT", and nothing once that has passed.
 * - Running in the room: "In the room now", whatever the planned close says.
 * - Closes in more than seven days: "Lots close from Thu 17 Dec, 18:00 GMT".
 * - Within seven days: "Closes in 1 day 15 hours"; in the final hour it counts seconds and is urgent.
 * - Past its first close, lots still open: "Lots closing now".
 *
 * "Closes now" is never a result.
 */
export function saleCloseLineWith(
  input: SaleCloseLineInput,
  momentText: (firstCloseAt: Date, now: Date, zone: string) => string,
): SaleCloseLine | null {
  const { firstCloseAt, now, zone, deliveryMode, inRoomNow, external, ticking = true } = input;
  const msLeft = firstCloseAt.getTime() - now.getTime();
  const date = (): SaleCloseLine => ({
    kind: "date",
    text: `Lots close from ${momentText(firstCloseAt, now, zone)}`,
    icon: "clock",
    ...CALM,
  });

  if (external) return msLeft > 0 ? date() : null;
  if (inRoomNow && deliveryMode !== "online") {
    return { kind: "inRoom", text: "In the room now", icon: "room", ...CALM };
  }
  if (msLeft <= 0) return { kind: "closingNow", text: "Lots closing now", icon: "clock", ...CALM };
  if (msLeft > TIME_LEFT_DATE_BEYOND_MS) return date();

  const band = timeLeftBand(msLeft);
  const ticksEverySecond = ticking && timeLeftShowsSeconds(msLeft);
  return {
    kind: "countdown",
    msLeft,
    text: `Closes in ${formatTimeLeft(msLeft, { showSeconds: ticksEverySecond })}`,
    icon: "clock",
    urgent: band.tone !== "calm",
    ticksEverySecond,
    tone: band.tone,
  };
}

/**
 * What a surface needs to word a sale's close itself, with the visitor's clock. Plain data, so a
 * server component can hand it to the client piece that keeps the line current.
 */
export type SaleCloseSpec = Omit<SaleCloseLineInput, "firstCloseAt" | "now" | "ticking"> & {
  /** When the first lot closes, ISO 8601. */
  firstCloseAt: string;
};

/**
 * The line for a spec at `nowMs`, by the one rule, run without the date formatter: a date keeps
 * `dateText`, the text the server drew with it.
 */
export function saleCloseLineAt(
  spec: SaleCloseSpec,
  nowMs: number,
  dateText: string,
): SaleCloseLine | null {
  const line = saleCloseLineWith(
    { ...spec, firstCloseAt: new Date(spec.firstCloseAt), now: new Date(nowMs) },
    () => "",
  );
  return line?.kind === "date" ? { ...line, text: dateText } : line;
}

/**
 * Milliseconds until the line for `spec` can next read differently, or `null` when it never will
 * (in the room, lots closing now, a past ATG date). Aligned to the close time, so minutes turn
 * over and seconds start exactly where the words change.
 */
export function saleCloseWakeMs(spec: SaleCloseSpec, nowMs: number): number | null {
  const line = saleCloseLineAt(spec, nowMs, "");
  if (!line || line.kind === "inRoom" || line.kind === "closingNow") return null;
  const msLeft = Date.parse(spec.firstCloseAt) - nowMs;
  if (line.kind === "date") {
    // Beyond a week a sale run on ATG stays a date; otherwise the date becomes a count.
    return spec.external ? null : Math.min(msLeft - TIME_LEFT_DATE_BEYOND_MS, DATE_RECHECK_MS);
  }
  const step = line.ticksEverySecond ? SECOND_MS : MINUTE_MS;
  const toNextStep = msLeft % step || step;
  // Seconds begin when one hour is left: never sleep past that moment.
  return line.ticksEverySecond ? toNextStep : Math.min(toNextStep, msLeft - HOUR_MS + 1);
}
