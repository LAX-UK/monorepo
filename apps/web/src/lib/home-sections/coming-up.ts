import { atgDisplaySale } from "@/lib/catalog/atg-catalog-display";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { buildLotStrip } from "@/lib/home-sections/lot-strip";
import type {
  HomeCardImage,
  HomeComingUp,
  HomeComingUpLayout,
  HomeComingUpRow,
} from "@/lib/home-sections/types";
import { coverTimeLeft } from "@/lib/marketing-cover/cover-time";
import type { SaleListRow } from "@/lib/sale-list-row";
import { formatSaleLotsLabel } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import {
  LONDON_TIME_ZONE,
  formatDate,
  formatDayMonth,
  formatTimeWithZone,
  formatWeekday,
  toDate,
} from "@auction/datetime";
import type { Lot, Sale } from "@auction/types";

const HOUR_MS = 60 * 60 * 1000;

export const CONSIGN_HREF = "/sell";

export function deliveryLine(sale: Sale): string {
  if (sale.deliveryMode === "online") return "Online";
  const place = sale.locationCity?.trim();
  if (sale.deliveryMode === "hybrid") return "Online and in the room";
  return place ? `In the room, ${place}` : "In the room";
}

function consignmentDeadline(sale: Sale, now: Date): Date | null {
  const deadline = toDate(sale.consignmentDeadline);
  return deadline && deadline.getTime() > now.getTime() ? deadline : null;
}

/** Always day and month, the year only when it is not this year; the weekday and time beside it. */
function dates(sale: Sale, now: Date): Pick<HomeComingUpRow, "dateMain" | "dateSub"> {
  const start = sale.startTime;
  return {
    dateMain: formatDayMonth(start, LONDON_TIME_ZONE, now),
    dateSub: `${formatWeekday(start, LONDON_TIME_ZONE)} · ${formatTimeWithZone(start, LONDON_TIME_ZONE)}`,
  };
}

/** The sale's staff-chosen cover, when it has one; the card crops it at the focal point staff set. */
function coverImage(sale: Sale): HomeCardImage | null {
  const slot = sale.coverSlotAssets?.default;
  return slot ? { src: slot.src, alt: slot.alt, focal: slot.focal } : null;
}

/** One sale stands alone as a wide card; two or three sit in a row. */
export function comingUpLayout(count: number): HomeComingUpLayout {
  return count <= 1 ? "feature" : "row";
}

/**
 * What the date block does not say: how long to go. Nothing beyond a week (the date is enough),
 * days and hours within it, seconds in the final hour, "Live now" once the start has passed.
 */
function timeFor(sale: Sale, now: Date): HomeComingUpRow["time"] {
  const ms = sale.startTime.getTime() - now.getTime();
  if (ms <= 0) return { text: "Live now" };
  const left = coverTimeLeft(ms);
  if (!left) return null;
  if (ms >= HOUR_MS) return { text: `Opens in ${left}` };
  return {
    text: `Opens in ${left}`,
    tick: { endsAt: sale.startTime.toISOString(), template: "Opens in {time}" },
  };
}

/** What the strip draws from: the lots the page read for each coming-up sale, and the lots taken. */
export type ComingUpLots = {
  /** The lots read for a sale; a sale not in it gets no strip (never a guess from its preview). */
  lotsBySale?: ReadonlyMap<string, readonly Lot[]>;
  /** Ids the cover, hang and rails already placed: each lot appears once on the page. */
  claimed?: ReadonlySet<string>;
  /** Names a lot's department for the strip's per-department cap. */
  departmentOf?: (lot: Lot) => string;
};

function rowFor(
  row: SaleListRow,
  now: Date,
  layout: HomeComingUpLayout,
  pool: ComingUpLots,
): HomeComingUpRow {
  const sale = atgDisplaySale(row.sale, now);
  const deadline = consignmentDeadline(sale, now);
  const hasLots = row.lotCount > 0;
  const typeLabel = deliveryLine(sale);
  const lotsLabel = hasLots ? formatSaleLotsLabel(row.lotCount) : null;
  const meta = [
    typeLabel,
    lotsLabel,
    !hasLots && deadline ? `consignments close ${formatDate(deadline, LONDON_TIME_ZONE)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
  const action =
    hasLots || !deadline
      ? { href: salePath(sale), label: hasLots ? "Preview" : "View sale" }
      : { href: CONSIGN_HREF, label: "Consign a work" };
  // A strip comes only from a full read of the sale: when the read failed there is no strip, not
  // one ranked among the few lots the sales list previews.
  const lots = pool.lotsBySale?.get(sale.id);
  return {
    id: sale.id,
    href: salePath(sale),
    title: sale.title,
    meta,
    typeLabel,
    lotsLabel,
    image: coverImage(sale),
    time: timeFor(sale, now),
    action,
    strip:
      hasLots && lots
        ? buildLotStrip({
            sale,
            lots,
            lotCount: row.lotCount,
            layout,
            claimed: pool.claimed ?? new Set(),
            departmentOf: pool.departmentOf ?? ((lot) => lot.categoryId),
          })
        : null,
    ...dates(sale, now),
  };
}

/** The sales still to come, soonest first, as an exhibition-style list. `null` when none. */
export function buildComingUp(
  rows: readonly SaleListRow[],
  saleIds: readonly string[],
  now: Date,
  pool: ComingUpLots = {},
): HomeComingUp | null {
  const byId = new Map(rows.map((row) => [row.sale.id, row]));
  const picked = saleIds
    .flatMap((id) => byId.get(id) ?? [])
    .slice(0, HOME_SECTION_LIMITS.comingUp.max);
  if (picked.length < HOME_SECTION_LIMITS.comingUp.min) return null;
  const layout = comingUpLayout(picked.length);
  return {
    rows: picked.map((row) => rowFor(row, now, layout, pool)),
    layout,
    seeAll: { href: "/sales", label: "Auction calendar" },
  };
}
