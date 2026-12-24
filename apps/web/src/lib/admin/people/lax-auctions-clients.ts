import type { AdminUserLaxAuctionsFilter } from "@/lib/data/http/admin-users.types";
import { LONDON_TIME_ZONE, dayKey } from "@auction/datetime";
import {
  DEFAULT_DATE_PRESETS,
  type DateRangePreset,
  formatStaffDate,
  shiftDay,
} from "@auction/staff-ui";

/**
 * What the Clients list shows about LAX Auctions (the auction site at auctions.lax.bid): the
 * filter section, its chips, the first sign-in range and the column's readings. Pure, so the list,
 * the chips and the tests read the facts one way.
 */

/** The filter sheet's "LAX Auctions" options, in the order the design lists them. */
export const LAX_AUCTIONS_FILTER_OPTIONS: ReadonlyArray<{
  value: AdminUserLaxAuctionsFilter;
  label: string;
}> = [
  { value: "joined", label: "Joined via LAX Auctions" },
  { value: "existing", label: "Existing accounts, first sign-in" },
  { value: "signed_in", label: "Any LAX Auctions sign-in" },
  { value: "none", label: "No sign-in yet" },
];

export const LAX_AUCTIONS_FILTER_CHIP_LABELS: Record<AdminUserLaxAuctionsFilter, string> = {
  joined: "LAX Auctions: joined via",
  existing: "LAX Auctions: existing accounts",
  signed_in: "LAX Auctions: any sign-in",
  none: "LAX Auctions: no sign-in yet",
};

export const LAX_AUCTIONS_COLUMN_LABEL = "First LAX Auctions sign-in";
export const LAX_AUCTIONS_JOINED_VIA_LABEL = "Joined via LAX Auctions";

/** The list's one team view for the joined fact; its query is `laxAuctions=joined`. */
export const LAX_AUCTIONS_JOINED_TEAM_VIEW = {
  id: "lax-auctions-joined",
  label: LAX_AUCTIONS_JOINED_VIA_LABEL,
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Day = { year: number; month: number; day: number };

function readDay(iso: string): Day | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function dayText(d: Day, withYear: boolean): string {
  return `${d.day} ${MONTHS[d.month - 1] ?? ""}${withYear ? ` ${d.year}` : ""}`;
}

/**
 * A range of London calendar days as a chip reads it: "22–28 Feb", "28 Feb–3 Mar", "from 22 Feb",
 * "until 28 Feb". The year shows only when it is not the current one.
 */
export function laxFirstRangeLabel(
  from: string | undefined,
  to: string | undefined,
  now: Date = new Date(),
): string {
  const a = from ? readDay(from) : null;
  const b = to ? readDay(to) : null;
  const thisYear = Number(dayKey(now, LONDON_TIME_ZONE).slice(0, 4));
  if (a && b) {
    const withYear = a.year !== thisYear || b.year !== thisYear;
    if (a.year === b.year && a.month === b.month && a.day === b.day) return dayText(a, withYear);
    if (a.year === b.year && a.month === b.month) {
      return `${a.day}–${dayText(b, withYear)}`;
    }
    return `${dayText(a, withYear)}–${dayText(b, withYear)}`;
  }
  if (a) return `from ${dayText(a, a.year !== thisYear)}`;
  if (b) return `until ${dayText(b, b.year !== thisYear)}`;
  return "";
}

/**
 * The Monday of the London calendar week that holds `day` (`YYYY-MM-DD`). `day` is already a London
 * date, so the weekday is that date's own and no clock or zone comes into it. The week and month
 * edges the API's summary counts with (`startOfWeek`, `startOfMonth` in `@auction/datetime`) read
 * the same dates.
 */
function weekStartOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return shiftDay(day, -((weekday + 6) % 7));
}

/**
 * The kit's date presets plus "This week" (from Monday) and "This month" (from the 1st), on the
 * London calendar, both running to today.
 */
export const LAX_AUCTIONS_RANGE_PRESETS: readonly DateRangePreset[] = [
  ...DEFAULT_DATE_PRESETS,
  {
    id: "this-week",
    label: "This week",
    range: (today) => ({ from: weekStartOf(today), to: today }),
  },
  {
    id: "this-month",
    label: "This month",
    range: (today) => ({ from: `${today.slice(0, 8)}01`, to: today }),
  },
];

/** "Mon 11 Jan": the day recording started, the hint on every screen that shows the facts. */
export function recordedFromLabel(recordedFrom: string, now: Date = new Date()): string {
  return formatStaffDate(recordedFrom, now);
}

/** The facts a client row carries about LAX Auctions. */
export type LaxAuctionsFacts = {
  joinedAt: string | null;
  firstSignedInAt: string | null;
};

/**
 * What the "First LAX Auctions sign-in" cell shows:
 * a date (with "Joined via LAX Auctions" under it when the account joined there), "Not yet" for an
 * account that joined there but has not signed in, or nothing recorded.
 */
export type LaxFirstCell =
  | { kind: "date"; at: string; joinedVia: boolean }
  | { kind: "not-yet"; joinedVia: true }
  | { kind: "none" };

export function laxFirstCell(facts: LaxAuctionsFacts): LaxFirstCell {
  if (facts.firstSignedInAt) {
    return { kind: "date", at: facts.firstSignedInAt, joinedVia: facts.joinedAt !== null };
  }
  if (facts.joinedAt) return { kind: "not-yet", joinedVia: true };
  return { kind: "none" };
}

/** A phone row's two lines about LAX Auctions; null leaves the line out. */
export type LaxPhoneLines = {
  first: { kind: "date"; at: string } | { kind: "not-yet" };
  joinedVia: boolean;
} | null;

export function laxPhoneLines(facts: LaxAuctionsFacts): LaxPhoneLines {
  const cell = laxFirstCell(facts);
  if (cell.kind === "none") return null;
  if (cell.kind === "not-yet") return { first: { kind: "not-yet" }, joinedVia: true };
  return { first: { kind: "date", at: cell.at }, joinedVia: cell.joinedVia };
}

/**
 * Who sees the filter section, the column, the team view and the range: everyone who can open
 * Clients, and only once recording has started. The overview and the API follow the same rule.
 */
export type LaxAuctionsRecording = { recordedFrom: string };

export function laxAuctionsForViewer(input: {
  canOpenClients: boolean;
  recording: LaxAuctionsRecording | null;
}): LaxAuctionsRecording | null {
  return input.canOpenClients ? input.recording : null;
}
