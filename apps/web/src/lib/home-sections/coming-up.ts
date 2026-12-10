import { atgDisplaySale } from "@/lib/catalog/atg-catalog-display";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { pickSalePicture, saleRowCover } from "@/lib/home-sections/sale-picture";
import type { HomeComingUp, HomeComingUpRow } from "@/lib/home-sections/types";
import { coverTimeLeft } from "@/lib/marketing-cover/cover-time";
import type { SaleListRow } from "@/lib/sale-list-row";
import { formatSaleLotsLabel } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import { LONDON_TIME_ZONE, formatDate, formatWhen, toDate } from "@auction/datetime";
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

/**
 * What the date line does not say: how long to go. Nothing beyond a week (the date is enough),
 * days and hours within it, seconds in the final hour, "Opening now" once the start has passed.
 * A sale run on the partner platform says nothing here: its clock is theirs.
 */
function timeFor(sale: Sale, now: Date): HomeComingUpRow["time"] {
  if (sale.sellingPlatform === "atg") return null;
  const ms = sale.startTime.getTime() - now.getTime();
  if (ms <= 0) return { text: "Opening now" };
  const left = coverTimeLeft(ms);
  if (!left) return null;
  if (ms >= HOUR_MS) return { text: `Opens in ${left}` };
  return {
    text: `Opens in ${left}`,
    tick: { endsAt: sale.startTime.toISOString(), template: "Opens in {time}" },
  };
}

/** What each row's picture draws from. */
export type ComingUpLots = {
  /** The lots read for a sale; a sale not in it has no lead lot (never a guess from its preview). */
  lotsBySale?: ReadonlyMap<string, readonly Lot[]>;
  /** Ids the cover, hang, rails and Also live pictures already placed: each lot appears once. */
  claimed?: ReadonlySet<string>;
};

function rowFor(row: SaleListRow, now: Date, pool: ComingUpLots): HomeComingUpRow {
  const sale = atgDisplaySale(row.sale, now);
  const deadline = consignmentDeadline(sale, now);
  const hasLots = row.lotCount > 0;
  const meta = [
    deliveryLine(sale),
    hasLots ? formatSaleLotsLabel(row.lotCount) : null,
    !hasLots && deadline ? `consignments close ${formatDate(deadline, LONDON_TIME_ZONE)}` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
  const consign = hasLots || !deadline ? null : { href: CONSIGN_HREF, label: "Consign a work" };
  return {
    id: sale.id,
    href: salePath(sale),
    title: sale.title,
    meta,
    when: formatWhen(sale.startTime, LONDON_TIME_ZONE, now),
    startsAt: sale.startTime.toISOString(),
    picture: pickSalePicture({
      cover: saleRowCover(sale),
      lots: pool.lotsBySale?.get(sale.id) ?? [],
      featuredLotIds: sale.featuredLotIds,
      claimed: pool.claimed ?? new Set(),
    }),
    time: timeFor(sale, now),
    consign,
  };
}

/** The sales still to come, soonest first, as compact sale rows. `null` when none. */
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
  return {
    rows: picked.map((row) => rowFor(row, now, pool)),
    seeAll: { href: "/sales", label: "Auction calendar" },
  };
}
