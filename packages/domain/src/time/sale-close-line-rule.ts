import {
  TIME_LEFT_DATE_BEYOND_MS,
  type TimeLeftTone,
  formatTimeLeft,
  timeLeftBand,
  timeLeftShowsSeconds,
} from "../lot-page/time-left.js";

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
  const { firstCloseAt, now, zone, deliveryMode, inRoomNow, external } = input;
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
  const ticksEverySecond = timeLeftShowsSeconds(msLeft);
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
