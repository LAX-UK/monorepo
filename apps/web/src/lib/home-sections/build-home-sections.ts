import { type AlertPictureSource, buildAlerts } from "@/lib/home-sections/alerts";
import { buildHomeArtists } from "@/lib/home-sections/artists";
import { buildComingUp } from "@/lib/home-sections/coming-up";
import { buildDepartments } from "@/lib/home-sections/departments";
import type { ArtistNames } from "@/lib/home-sections/lot-card";
import { catalogueOrder, soldOrder } from "@/lib/home-sections/lot-order";
import { type LotPoolKind, buildLotPoolSection } from "@/lib/home-sections/lot-pool-section";
import { type LotRailKind, buildLotRail } from "@/lib/home-sections/lot-rail";
import { buildNotableResults } from "@/lib/home-sections/notable-results";
import { buildPress } from "@/lib/home-sections/press";
import { isPreviewableLot } from "@/lib/home-sections/previewable-lot";
import { buildResultsBand } from "@/lib/home-sections/results-band";
import { lotIdsOf } from "@/lib/home-sections/sale-picture";
import { buildSelling } from "@/lib/home-sections/selling";
import type { HomeSections } from "@/lib/home-sections/types";
import type { SaleListRow } from "@/lib/sale-list-row";
import {
  type HomeSectionId,
  type HomeSellingImages,
  type HomeStateResult,
  type LotMediaTreatmentIndex,
  pruneEmptyHomeSections,
  resolveHomeSellingImages,
} from "@auction/domain";
import type { Category, Lot, PressArchiveEntry, PublicArtistDirectoryRow } from "@auction/types";

export type HomeSectionsSource = {
  state: HomeStateResult;
  now: Date;
  /** Every sale read for the page: live, scheduled and ended. */
  rows: readonly SaleListRow[];
  /** Lots read for each sale the page draws from. */
  lotsBySale: ReadonlyMap<string, readonly Lot[]>;
  /** The lots the lot-bearing sections were given, after each lot was placed once. */
  placed: { rail: readonly Lot[]; notable: readonly Lot[] };
  /** Ids of every lot the page placed (the cover and each allocated slot), so no card repeats one. */
  claimedLotIds?: ReadonlySet<string>;
  /** Lots read only for the Coming up pictures and the lots section (never read per card). */
  comingUpLots?: ReadonlyMap<string, readonly Lot[]>;
  artistNames: ArtistNames;
  categories: readonly Category[];
  artists: readonly PublicArtistDirectoryRow[];
  press: readonly PressArchiveEntry[];
  /** How each department shows its lots on a card. Left out, every lot is a wall work. */
  treatments?: LotMediaTreatmentIndex;
  /** The still picture staff set for the selling band, read only when nothing else can show. */
  sellingStaffImage?: string | null;
};

type Builder<K extends HomeSectionId> = (source: HomeSectionsSource) => HomeSections[K] | null;

const rowOf = (source: HomeSectionsSource, id: string | null | undefined) =>
  id ? source.rows.find((row) => row.sale.id === id) : undefined;

function railBuilder<K extends LotRailKind>(kind: K): Builder<K> {
  return (source) => {
    const row = rowOf(source, source.state.leadSaleId);
    if (!row) return null;
    return buildLotRail({
      kind,
      sale: row.sale,
      lots: source.placed.rail,
      lotCount: row.lotCount,
      artistNames: source.artistNames,
      now: source.now,
      treatments: source.treatments ?? {},
    });
  };
}

function poolBuilder<K extends LotPoolKind>(kind: K): Builder<K> {
  return (source) =>
    buildLotPoolSection({
      kind,
      lots: source.placed.rail,
      rows: source.rows,
      liveSaleIds: source.state.liveSaleIds,
      artistNames: source.artistNames,
      now: source.now,
      treatments: source.treatments ?? {},
    });
}

const resultsBand: Builder<"recentResults"> = (source) => {
  const betweenSeasons = source.state.state === "betweenSeasons";
  return buildResultsBand({
    // Between seasons the band reaches back the full twelve months; otherwise 90 days.
    rows: (betweenSeasons
      ? source.state.resultsBandSaleIds
      : source.state.recentResultsSaleIds
    ).flatMap((id) => rowOf(source, id) ?? []),
    subtitle: betweenSeasons
      ? "The last twelve months at lax bid"
      : "Prices include buyer’s premium",
    now: source.now,
  });
};

const notableResults: Builder<"notableResults"> = (source) =>
  buildNotableResults({
    lots: source.placed.notable,
    saleOf: (lot) => (lot.saleId ? (rowOf(source, lot.saleId)?.sale ?? null) : null),
    artistNames: source.artistNames,
    now: source.now,
    treatments: source.treatments ?? {},
  });

/**
 * The lots the page already read for a sale: the full read when it made one, else the preview
 * lots the sales list carries. Never a new read.
 */
function lotsOf(source: HomeSectionsSource, id: string): readonly Lot[] {
  return source.lotsBySale.get(id) ?? rowOf(source, id)?.lots ?? [];
}

/**
 * The sale coming up whose highlights the selling band may show: the lead when it is scheduled,
 * else the next scheduled one. Never a live sale: the band captions these "Coming up at lax bid".
 */
function comingUpSellingSaleId(source: HomeSectionsSource): string | undefined {
  const lead = rowOf(source, source.state.leadSaleId)?.sale;
  if (lead?.status === "scheduled") return lead.id;
  return source.state.comingUpSaleIds[0];
}

/**
 * The selling band's pictures: works sold in the newest sale with results, topped up from the
 * next ones; then the highlights of the sale coming up; then staff's still; then none.
 */
export function homeSellingImages(source: HomeSectionsSource): HomeSellingImages {
  const soldBySale = source.state.resultsBandSaleIds.map((id) =>
    soldOrder(lotsOf(source, id)).map((lot) => lot.images[0]),
  );
  const upcomingId = comingUpSellingSaleId(source);
  const upcoming = upcomingId ? rowOf(source, upcomingId)?.sale : undefined;
  const comingUp = upcoming
    ? catalogueOrder(
        lotsOf(source, upcoming.id).filter(
          (lot) => lot.status === "active" || lot.status === "scheduled",
        ),
        upcoming.featuredLotIds ?? [],
      ).map((lot) => lot.images[0])
    : [];
  return resolveHomeSellingImages({
    soldBySale,
    comingUp,
    staffImage: source.sellingStaffImage ?? null,
  });
}

/** Whether only staff's still could fill the selling band, so the page should read it. */
export function homeSellingNeedsStaffImage(source: HomeSectionsSource): boolean {
  return (
    source.state.sections.includes("selling") &&
    homeSellingImages({ ...source, sellingStaffImage: null }).source === "placeholder"
  );
}

const selling: Builder<"selling"> = (source) =>
  buildSelling({
    scheduledSales: source.rows
      .map((row) => row.sale)
      .filter((sale) => sale.status === "scheduled"),
    images: homeSellingImages(source),
    now: source.now,
  });

const mergedLots = new WeakMap<HomeSectionsSource, ReadonlyMap<string, readonly Lot[]>>();

/**
 * The lots of each sale for the sections about open sales: the full read, with the lots read for
 * the sales coming up winning. Built once per source, so Coming up and the alerts card agree.
 */
function openSaleLots(source: HomeSectionsSource): ReadonlyMap<string, readonly Lot[]> {
  let merged = mergedLots.get(source);
  if (!merged) {
    merged = new Map([...source.lotsBySale, ...(source.comingUpLots ?? [])]);
    mergedLots.set(source, merged);
  }
  return merged;
}

const comingUp: Builder<"comingUp"> = (source) =>
  buildComingUp(source.rows, source.state.comingUpSaleIds, source.now, {
    lotsBySale: openSaleLots(source),
    claimed: source.claimedLotIds ?? new Set(),
  });

/**
 * The lots the page has placed (the lots sections, the Coming up and Also live pictures):
 * the Departments tiles must not repeat their pictures.
 */
function shownLotIds(source: HomeSectionsSource): ReadonlySet<string> {
  const rows = source.state.sections.includes("comingUp") ? (comingUp(source)?.rows ?? []) : [];
  return new Set([
    ...lotIdsOf(rows.map((row) => row.picture)),
    ...source.placed.rail.map((lot) => lot.id),
    ...(source.claimedLotIds ?? []),
  ]);
}

const departments: Builder<"departments"> = (source) => {
  const shown = shownLotIds(source);
  return buildDepartments(
    source.categories,
    [...source.lotsBySale.values()].flat().filter((lot) => !shown.has(lot.id)),
  );
};

/**
 * The pictures the alerts panel may show, most telling first: works sold in the newest sale with
 * results; else the lots of the live then upcoming sales (catalogue order, only lots a card may
 * preview); else the department pictures the Departments section already shows.
 */
function alertPictureSources(source: HomeSectionsSource): AlertPictureSource[] {
  const bandId = source.state.resultsBandSaleIds[0];
  const sold = soldOrder(bandId ? lotsOf(source, bandId) : []);
  const { liveSaleIds, leadSaleId, comingUpSaleIds } = source.state;
  const openSaleIds = [...new Set([...liveSaleIds, leadSaleId, ...comingUpSaleIds])];
  const open = openSaleIds.flatMap((id) => {
    const sale = id ? rowOf(source, id)?.sale : undefined;
    if (!sale) return [];
    const lots = openSaleLots(source).get(sale.id) ?? rowOf(source, sale.id)?.lots ?? [];
    return [
      catalogueOrder(
        lots.filter((lot) => isPreviewableLot(lot, sale)),
        sale.featuredLotIds ?? [],
      ).map((lot) => lot.images[0]),
    ];
  });
  return [
    sold.map((lot) => lot.images[0]),
    ...open,
    (departments(source) ?? []).map((department) => department.imageUrl),
  ];
}

/** One builder per section: a section is added here, not in an if-chain. */
const BUILDERS: { [K in HomeSectionId]: Builder<K> } = {
  bidNow: poolBuilder("bidNow"),
  highlights: poolBuilder("highlights"),
  forYou: () => true,
  topLotsOfSale: railBuilder("topLotsOfSale"),
  comingUp,
  notableResults,
  recentResults: resultsBand,
  departments,
  artists: (source) => buildHomeArtists(source.artists),
  selling,
  alerts: (source) => buildAlerts(alertPictureSources(source)),
  fromLaxAndPress: (source) => buildPress(source.press),
};

/**
 * The sections of the home state with something to show, keyed by section. A section with
 * nothing to show is absent, never emptied.
 */
export function buildHomeSections(source: HomeSectionsSource): HomeSections {
  const sections: Record<string, unknown> = {};
  for (const id of source.state.sections) {
    const section = (BUILDERS[id] as Builder<HomeSectionId>)(source);
    if (section) sections[id] = section;
  }
  return sections as HomeSections;
}

/** The ids to render, in the state's order, once the empty ones are dropped. */
export function visibleHomeSections(
  state: Pick<HomeStateResult, "sections">,
  sections: HomeSections,
): HomeSectionId[] {
  return pruneEmptyHomeSections(state.sections, (id) => sections[id] !== undefined);
}
