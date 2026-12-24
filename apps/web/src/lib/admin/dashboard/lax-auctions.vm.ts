import type { LaxAuctionsSlice } from "@/lib/admin/dashboard/lax-auctions.slice";
import {
  type MetricCellItem,
  formatStaffCalendarDay,
  formatStaffDate,
  formatStaffNumber,
} from "@auction/staff-ui";

const CLIENTS_PATH = "/admin/clients";

/** "Joined via LAX Auctions": the Clients team view the strip's action opens. */
export const LAX_AUCTIONS_ACTION = {
  label: "Open in Clients",
  href: `${CLIENTS_PATH}?laxAuctions=joined`,
} as const;

export type LaxAuctionsStrip = {
  /** The strip's accessible name. */
  label: "LAX Auctions";
  /** What the numbers cover, in the strip's period line. */
  period: string;
  action: typeof LAX_AUCTIONS_ACTION;
  items: MetricCellItem[];
};

/** The Clients list link for a count: the filter and the summary's own date, nothing recomputed. */
function clientsHref(filter: Record<string, string>): string {
  return `${CLIENTS_PATH}?${new URLSearchParams(filter).toString()}`;
}

function count(
  label: string,
  id: string,
  week: number,
  month: number,
  href: string,
): MetricCellItem {
  return {
    id,
    label,
    value: formatStaffNumber(week),
    hint: `${formatStaffNumber(month)} this month`,
    // An empty list is not worth a click, so a zero links nowhere.
    ...(week > 0 ? { href } : {}),
  };
}

function unavailable(label: string, id: string): MetricCellItem {
  return { id, label, value: null, hint: "Couldn't load" };
}

/**
 * The Overview's LAX Auctions strip, or null where nothing is shown: recording has not started,
 * or the person has no access (the loader leaves those as "not-started"). Every link carries the
 * summary's own `YYYY-MM-DD` week start, so a count equals the rows its link opens.
 */
export function laxAuctionsStrip(slice: LaxAuctionsSlice, now: Date): LaxAuctionsStrip | null {
  if (slice.status === "not-started") return null;
  if (slice.status === "unavailable") {
    return {
      label: "LAX Auctions",
      period: "LAX Auctions this week.",
      action: LAX_AUCTIONS_ACTION,
      items: [
        unavailable("Joined via LAX Auctions", "lax-auctions-joined"),
        unavailable("Existing accounts, first sign-in", "lax-auctions-existing"),
      ],
    };
  }
  const summary = slice.data;
  return {
    label: "LAX Auctions",
    period: `LAX Auctions this week, from ${formatStaffCalendarDay(summary.weekStart, now)}. Recorded from ${formatStaffDate(summary.recordedFrom, now)}.`,
    action: LAX_AUCTIONS_ACTION,
    items: [
      count(
        "Joined via LAX Auctions",
        "lax-auctions-joined",
        summary.joined.week,
        summary.joined.month,
        clientsHref({ laxAuctions: "joined", createdFrom: summary.weekStart }),
      ),
      count(
        "Existing accounts, first sign-in",
        "lax-auctions-existing",
        summary.existing.week,
        summary.existing.month,
        clientsHref({ laxAuctions: "existing", laxFirstFrom: summary.weekStart }),
      ),
    ],
  };
}
