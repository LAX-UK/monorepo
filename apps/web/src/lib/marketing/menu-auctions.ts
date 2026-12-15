import { atgDisplaySale, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { formatWholeMoney } from "@/lib/format-currency";
import { pickSalePicture, saleRowCover } from "@/lib/home-sections/sale-picture";
import { coverDay } from "@/lib/marketing-cover/cover-time";
import type { SaleListRow } from "@/lib/sale-list-row";
import { salePath } from "@/lib/seo/url";
import { lineForSpec, saleCloseSpec } from "@/lib/time/sale-close";
import { LONDON_TIME_ZONE, dayKey, formatTimeWithZone, formatWhen } from "@auction/datetime";
import { saleFormatHomeLine } from "@auction/domain/sale-words";
import type { Sale } from "@auction/types";

/** Tiles the Auctions menu can show at its widest. */
export const MENU_AUCTION_LIMIT = 6;
/** Candidates read for the coming-up and results fills. */
export const MENU_AUCTION_FETCH = 18;
/** At most this many coming-up or results tiles per department while others have candidates. */
export const MENU_AUCTION_DEPARTMENT_CAP = 2;
/** How far ahead (coming up) or back (results) another department's candidate counts. */
export const MENU_AUCTION_COMING_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const MENU_AUCTION_RESULTS_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Where a tile's picture comes from: staff's cover, a lot on the work mat, or nothing (hatch). */
export type MenuAuctionPicture =
  | { kind: "cover"; src: string; focal: { x: number; y: number } }
  | { kind: "work"; src: string }
  | { kind: "none"; src: null };

/** One sale in the Auctions menu, ready to draw. */
export type MenuAuctionTile = {
  id: string;
  href: string;
  title: string;
  picture: MenuAuctionPicture;
  /** Live sales carry the Live badge. */
  isLive: boolean;
  /** The first line under the title: the close or opening time, or a date. A live tile's badge leads it. */
  line1: string;
  /** The second line (department and format, or a result); null when there is nothing to say. */
  line2: string | null;
};

/** The state the row is in, which decides the heading and view-all link the panel draws. */
export type MenuAuctionsKind = "live" | "mixed" | "coming-up" | "results";

export type MenuAuctions = {
  kind: MenuAuctionsKind;
  tiles: MenuAuctionTile[];
};

/** A department's display name by category id (built from the public categories). */
export type MenuDepartmentLookup = ReadonlyMap<string, string>;

type Candidate = {
  row: SaleListRow;
  sale: Sale;
  department: string | null;
  /** An ATG sale whose end time has passed with lots still open: no Live badge, no tile. */
  closing: boolean;
};

function departmentOf(sale: Sale, departments: MenuDepartmentLookup): string | null {
  const first = sale.categoryIds?.[0] ?? sale.categoryId;
  return (first && departments.get(first)) || null;
}

function pictureFor(row: SaleListRow, sale: Sale): MenuAuctionPicture {
  const picture = pickSalePicture({
    cover: saleRowCover(sale),
    lots: row.lots,
    featuredLotIds: sale.featuredLotIds,
    claimed: new Set(),
  });
  if (picture.kind === "cover") return { kind: "cover", src: picture.src, focal: picture.focal };
  if (picture.kind === "lot") return { kind: "work", src: picture.src };
  return { kind: "none", src: null };
}

function formatLine(sale: Sale, department: string | null): string | null {
  const format = saleFormatHomeLine(sale.deliveryMode, null);
  return [department, format].filter(Boolean).join(" · ") || null;
}

/**
 * A sale is live from its instants (HM4): the LAX status says so, or its start has passed and its
 * end has not, or its saleroom is open (`inRoomNow`), which keeps a room sale live before its
 * planned start and past its planned end while lots sell.
 */
function isLive(sale: Sale, now: Date): boolean {
  if (sale.status !== "active" && sale.status !== "scheduled") return false;
  if (sale.inRoomNow === true) return true;
  if (sale.status === "active") return true;
  return sale.startTime.getTime() <= now.getTime() && sale.endTime.getTime() > now.getTime();
}

function isComingUp(sale: Sale, now: Date): boolean {
  return (
    sale.status === "scheduled" &&
    sale.inRoomNow !== true &&
    sale.startTime.getTime() > now.getTime()
  );
}

/**
 * "today, 18:00 GMT" when the moment falls on today's date in `zone`, else "Sat 19 Dec, 18:00 GMT".
 * Fixed times only (HM8): the panel can be open long after the page was drawn, and the pages that
 * carry it are cached, so a countdown drawn here would be wrong by the time it is read.
 */
function momentText(at: Date, now: Date, zone: string): string {
  if (dayKey(at, zone) === dayKey(now, zone)) return `today, ${formatTimeWithZone(at, zone)}`;
  return formatWhen(at, zone, now);
}

/**
 * The close line: the close rule's own words where they are a date or a state ("Lots close from
 * Sat 26 Dec, 18:00 GMT", "In the room now"), and the close time instead of its countdown within
 * seven days ("Closes today, 18:00 GMT"). A sale with no close line shows none, never an invented one.
 */
function liveLines(c: Candidate, now: Date): Pick<MenuAuctionTile, "line1" | "line2"> {
  const spec = saleCloseSpec(c.sale);
  const line = lineForSpec(spec, now);
  const format = formatLine(c.sale, c.department);
  if (!line) return { line1: format ?? "", line2: null };
  const text =
    line.kind === "countdown" ? `Closes ${momentText(c.sale.endTime, now, spec.zone)}` : line.text;
  return { line1: text, line2: format };
}

function liveTile(c: Candidate, now: Date): MenuAuctionTile {
  return {
    id: c.sale.id,
    href: salePath(c.sale),
    title: c.sale.title,
    picture: pictureFor(c.row, c.sale),
    isLive: true,
    ...liveLines(c, now),
  };
}

/** Dates beyond 7 days stay dates; a year not this one moves the time to line 2. Within a week: "Opens Sat 19 Dec, 11:00 GMT". */
function comingUpLines(c: Candidate, now: Date): Pick<MenuAuctionTile, "line1" | "line2"> {
  const start = c.sale.startTime;
  const dept = formatLine(c.sale, c.department);
  if (start.getTime() - now.getTime() < WEEK_MS) {
    return { line1: `Opens ${momentText(start, now, LONDON_TIME_ZONE)}`, line2: dept };
  }
  const when = formatWhen(start, LONDON_TIME_ZONE, now);
  if (/\b\d{4}\b/.test(when)) {
    const day = coverDay(start, now);
    const time = formatTimeWithZone(start, LONDON_TIME_ZONE);
    return { line1: day, line2: [time, c.department].filter(Boolean).join(" · ") };
  }
  return { line1: when, line2: dept };
}

function comingUpTile(c: Candidate, now: Date): MenuAuctionTile {
  return {
    id: c.sale.id,
    href: salePath(c.sale),
    title: c.sale.title,
    picture: pictureFor(c.row, c.sale),
    isLive: false,
    ...comingUpLines(c, now),
  };
}

function resultTile(c: Candidate, now: Date): MenuAuctionTile {
  const summary = c.row.resultsSummary;
  const ended = `Ended ${coverDay(c.sale.endTime, now)}`;
  let line2: string | null = null;
  if (summary?.state === "final") {
    line2 = summary.topLot?.priceWithPremium
      ? `Top lot ${formatWholeMoney(summary.topLot.priceWithPremium, summary.currency)}`
      : `${summary.soldCount} of ${summary.lotCount} sold`;
  }
  return {
    id: c.sale.id,
    href: salePath(c.sale),
    title: c.sale.title,
    picture: pictureFor(c.row, c.sale),
    isLive: false,
    line1: ended,
    line2,
  };
}

/**
 * Takes up to `room` candidates, in the order given, with at most `cap` per department while a
 * candidate of another department lies inside the window; places the cap leaves empty fill by
 * date. The result stays in the order given.
 */
function balanced(
  ordered: readonly Candidate[],
  room: number,
  inWindow: (c: Candidate) => boolean,
): Candidate[] {
  if (room <= 0) return [];
  const taken = new Set<Candidate>();
  const perDepartment = new Map<string, number>();
  const windowed = ordered.filter(inWindow);
  for (const c of windowed) {
    if (taken.size >= room) break;
    const key = c.department ?? `none:${c.sale.id}`;
    const count = perDepartment.get(key) ?? 0;
    if (count >= MENU_AUCTION_DEPARTMENT_CAP) continue;
    perDepartment.set(key, count + 1);
    taken.add(c);
  }
  for (const c of ordered) {
    if (taken.size >= room) break;
    taken.add(c);
  }
  return ordered.filter((c) => taken.has(c));
}

/**
 * The Auctions menu's tiles (design HM4, HM5, HM7): every live sale first (soonest close first,
 * never dropped for balance), then coming-up sales (soonest start first) filling to
 * {@link MENU_AUCTION_LIMIT}, and only when neither exists the latest sales with final results.
 * Test sales, unpublished and cancelled sales are never shown. A sale run on ATG is read by its
 * display status. `null` when there is nothing to show (the panel is the plain list).
 */
export function selectMenuAuctions(
  rows: readonly SaleListRow[],
  now: Date,
  departments: MenuDepartmentLookup = new Map(),
): MenuAuctions | null {
  const candidates: Candidate[] = rows.flatMap((row): Candidate[] => {
    if (row.sale.isTest) return [];
    // A sale run on ATG is read by its phase: bidding closed is a result, closing is not live.
    const phase = atgSalePhase(row.sale, now);
    const shown = atgDisplaySale(row.sale, now);
    const sale = phase === "finished" ? { ...shown, status: "ended" as const } : shown;
    return [
      { row, sale, department: departmentOf(sale, departments), closing: phase === "closing" },
    ];
  });
  const startMs = (c: Candidate) => c.sale.startTime.getTime();
  const endMs = (c: Candidate) => c.sale.endTime.getTime();

  const live = candidates
    .filter((c) => !c.closing && isLive(c.sale, now))
    .sort((a, b) => endMs(a) - endMs(b))
    .slice(0, MENU_AUCTION_LIMIT);
  const comingUp = candidates
    .filter((c) => !c.closing && isComingUp(c.sale, now))
    .sort((a, b) => startMs(a) - startMs(b))
    .slice(0, MENU_AUCTION_FETCH);

  if (live.length > 0 || comingUp.length > 0) {
    const fill = balanced(comingUp, MENU_AUCTION_LIMIT - live.length, (c) => {
      return startMs(c) - now.getTime() <= MENU_AUCTION_COMING_WINDOW_MS;
    });
    const tiles = [...live.map((c) => liveTile(c, now)), ...fill.map((c) => comingUpTile(c, now))];
    if (tiles.length === 0) return null;
    const kind: MenuAuctionsKind =
      live.length > 0 ? (fill.length > 0 ? "mixed" : "live") : "coming-up";
    return { kind, tiles };
  }

  const finished = candidates
    .filter(
      (c) =>
        !c.closing &&
        c.sale.status === "ended" &&
        c.row.resultsSummary?.state === "final" &&
        c.row.resultsSummary.lotCount > 0,
    )
    .sort((a, b) => endMs(b) - endMs(a))
    .slice(0, MENU_AUCTION_FETCH);
  const picked = balanced(
    finished,
    MENU_AUCTION_LIMIT,
    (c) => now.getTime() - endMs(c) <= MENU_AUCTION_RESULTS_WINDOW_MS,
  );
  if (picked.length === 0) return null;
  return { kind: "results", tiles: picked.map((c) => resultTile(c, now)) };
}
