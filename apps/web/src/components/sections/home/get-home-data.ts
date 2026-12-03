import "server-only";

import { getHomeCover, neutralHomeCover } from "@/components/sections/home/get-home-cover";
import {
  allocateHomePageLots,
  claimedLotIds,
  homePinnedSaleIds,
  planComingUpStripReads,
} from "@/components/sections/home/get-home-data.lot-pool";
import type {
  HomeJsonLdListEntry,
  HomePageData,
} from "@/components/sections/home/get-home-data.types";
import { getHomeExtras } from "@/components/sections/home/get-home-extras";
import { getHomeHangSales } from "@/components/sections/home/get-home-hang";
import {
  fetchHomeSales,
  fetchHomeSellingStaffImage,
} from "@/components/sections/home/home-fetchers";
import { atgDisplaySale, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { cachedResolveArtistNames } from "@/lib/data/artist-names.server";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { getServerWatchedLotIdSet } from "@/lib/data/http/watchlist.server";
import { buildHomeHang, hangSaleIds, planHomeHang } from "@/lib/hang/home-hang";
import { buildLiveNow } from "@/lib/hang/live-now";
import {
  type HomeSectionsSource,
  buildHomeSections,
  homeSellingNeedsStaffImage,
} from "@/lib/home-sections/build-home-sections";
import { departmentKeyOf } from "@/lib/home-sections/departments";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { catalogueOrder, notableOrder, soldOrder } from "@/lib/home-sections/lot-order";
import { coverSaleIds } from "@/lib/marketing-cover/home-cover";
import { resolveViewerParticipation } from "@/lib/presenters/viewer-participation";
import type { SaleListRow } from "@/lib/sale-list-row";
import { type HomeSaleFacts, liveTabSaleIds, resolveHomeState } from "@auction/domain";
import { HANG_MAX_WORKS } from "@auction/marketing-ui/hang/hang-layout";
import type { Lot } from "@auction/types";
import { cache } from "react";

export { HOME_UPCOMING_LIMIT } from "@/components/sections/home/get-home-data.constants";
export type {
  HomeJsonLdListEntry,
  HomePageData,
} from "@/components/sections/home/get-home-data.types";

import { HOME_UPCOMING_LIMIT } from "@/components/sections/home/get-home-data.constants";

/** Lots a home section may show: on sale, coming up or sold. Withdrawn and draft lots never. */
const HOME_LOT_STATUSES: ReadonlySet<Lot["status"]> = new Set(["active", "scheduled", "ended"]);

/** What the home state needs to know about a sale, with how many of its lots sold. */
function homeSaleFacts(row: SaleListRow): HomeSaleFacts {
  if (row.sale.status !== "ended") return row.sale;
  const summary = row.resultsSummary;
  return {
    ...row.sale,
    // Final figures give the count; a sale still settling has no results to show yet.
    soldLotCount: summary?.state === "final" ? summary.soldCount : summary ? null : undefined,
  };
}

function showable(lots: readonly Lot[] | undefined): Lot[] {
  return (lots ?? []).filter((lot) => HOME_LOT_STATUSES.has(lot.status));
}

/** The lead sale's lots in the order its rail reads, for the sections that have a rail. */
function railCandidates(
  state: { state: string; sections: readonly string[] },
  lots: readonly Lot[],
  featuredLotIds: readonly string[],
): Lot[] {
  if (state.sections.includes("topLotsOfSale")) return soldOrder(lots);
  if (state.sections.includes("inThisSale") || state.sections.includes("highlightsFromNextSale")) {
    return catalogueOrder(lots, featuredLotIds);
  }
  return [];
}

export const getHomeData = cache(async (): Promise<HomePageData> => {
  const [session, watchedSet] = await Promise.all([
    getServerSessionUser(),
    getServerWatchedLotIdSet(),
  ]);
  const isAuthenticated = Boolean(session);
  const watchedLotIds = Array.from(watchedSet);

  let salesRows: SaleListRow[] = [];
  let endedRows: SaleListRow[] = [];
  let salesLoaded = true;
  try {
    salesRows = await fetchHomeSales({
      statuses: ["scheduled", "active"],
      sort: "startAsc",
      limit: 12,
    });
  } catch (err) {
    salesLoaded = false;
    console.error("[getHomeData] data load failed", err);
  }
  try {
    // "The last 12 months" is the newest 12 ended sales within the results window: a cap on the
    // reads (one lot read per sale), generous at today's cadence of a sale or two a month.
    endedRows = await fetchHomeSales({ status: "ended", sort: "endDesc", limit: 12 });
  } catch (err) {
    console.error("[getHomeData] ended sales load failed", err);
  }

  // A sale run on ATG is a LAX draft: read as upcoming, live or ended, so the home state and cover
  // lead with it like any other sale (bidding itself stays on LAX Auctions).
  const phaseNow = new Date();
  const rows = [...salesRows, ...endedRows].map((row) => ({
    ...row,
    sale: atgDisplaySale(row.sale, phaseNow),
    atgPhase: atgSalePhase(row.sale, phaseNow),
  }));
  const allSales = rows.map((row) => row.sale);
  const homeState = resolveHomeState({
    sales: rows.map(homeSaleFacts),
    now: new Date(),
    pinnedSaleIds: homePinnedSaleIds(allSales),
  });
  const leadSale = allSales.find((sale) => sale.id === homeState.leadSaleId);
  const now = new Date();

  const resultsSaleId = homeState.sections.includes("recentResults")
    ? homeState.resultsBandSaleIds[0]
    : undefined;
  // The selling band shows works sold in the newest sale with results.
  const sellingSaleId = homeState.sections.includes("selling")
    ? homeState.resultsBandSaleIds[0]
    : undefined;
  // The notable results rank the year's sold lots, so every sale in the results band is read.
  const notableSaleIds = homeState.sections.includes("notableResults")
    ? homeState.resultsBandSaleIds
    : [];
  // Read alongside the lots: the departments' categories also name each notable lot's department.
  const extrasRead = getHomeExtras(homeState.sections);
  const pageSaleIds = new Set([
    ...coverSaleIds(homeState, allSales),
    ...hangSaleIds(homeState),
    ...liveTabSaleIds(homeState.liveSaleIds, homeState.leadSaleId),
    ...(resultsSaleId ? [resultsSaleId] : []),
    ...(sellingSaleId ? [sellingSaleId] : []),
  ]);
  // The Coming up cards' preview strips read their sales' lots in the same parallel read.
  const stripSaleIds = planComingUpStripReads(homeState, [...pageSaleIds, ...notableSaleIds]);
  const loadedAll = await getHomeHangSales(
    [...new Set([...pageSaleIds, ...notableSaleIds, ...stripSaleIds])],
    rows,
  );
  const extras = await extrasRead;
  // The sales read only for the strips or the notable results stay out of the maps the other
  // sections draw from, so the departments' pictures and the cover see the same sales as before.
  const loaded = loadedAll.filter((entry) => !stripSaleIds.includes(entry.sale.id));
  const comingUpLots = new Map(
    loadedAll
      .filter((entry) => stripSaleIds.includes(entry.sale.id))
      .map((entry) => [entry.sale.id, showable(entry.lots)]),
  );
  const allLots = new Map(loaded.map((entry) => [entry.sale.id, showable(entry.lots)]));
  const lotsBySale = new Map([...allLots].filter(([id]) => pageSaleIds.has(id)));
  const hangPlan = planHomeHang(homeState, loaded);
  // A failed read must not look like a quiet season: the cover then says nothing about any sale.
  const cover = salesLoaded
    ? await getHomeCover({ state: homeState, sales: rows, lotsBySale, now })
    : neutralHomeCover();

  const allocated = allocateHomePageLots({
    heroLots: cover.lots,
    hangLots: hangPlan?.candidates ?? [],
    hangLimit: HANG_MAX_WORKS,
    railLots: railCandidates(
      homeState,
      homeState.leadSaleId ? (lotsBySale.get(homeState.leadSaleId) ?? []) : [],
      leadSale?.featuredLotIds ?? [],
    ),
    railLimit: HOME_SECTION_LIMITS.lotRail.max,
    railMin: HOME_SECTION_LIMITS.lotRail.min,
    railRow: HOME_SECTION_LIMITS.lotRail.row,
    notableLots: notableOrder(
      notableSaleIds.flatMap((id) => allLots.get(id) ?? []),
      HOME_SECTION_LIMITS.notableResults.perDepartment,
      departmentKeyOf(extras.categories),
    ),
    notableLimit: HOME_SECTION_LIMITS.notableResults.max,
    notableMin: HOME_SECTION_LIMITS.notableResults.min,
    notableRow: HOME_SECTION_LIMITS.notableResults.row,
    resultsLots: soldOrder(resultsSaleId ? (lotsBySale.get(resultsSaleId) ?? []) : []),
    resultsLimit: HOME_SECTION_LIMITS.resultsLots.max,
    resultsMin: HOME_SECTION_LIMITS.resultsLots.min,
  });
  const hang = buildHomeHang(hangPlan, allocated.hang, now);
  const liveNow = buildLiveNow(
    homeState,
    loaded,
    hang,
    new Set(cover.lots.map((lot) => lot.id)),
    now,
  );

  const summary = rows.find((row) => row.sale.id === resultsSaleId)?.resultsSummary;
  const topLot = summary?.state === "final" ? summary.topLot : null;
  const topLotArtistId = topLot
    ? lotsBySale.get(resultsSaleId ?? "")?.find((lot) => lot.id === topLot.lotId)?.artistId
    : undefined;
  const artistNames = await cachedResolveArtistNames([
    ...allocated.rail.map((lot) => lot.artistId),
    ...allocated.notable.map((lot) => lot.artistId),
    ...allocated.results.map((lot) => lot.artistId),
    topLotArtistId,
  ]);

  const sectionsSource: HomeSectionsSource = {
    state: homeState,
    now,
    rows,
    lotsBySale,
    placed: { rail: allocated.rail, notable: allocated.notable, results: allocated.results },
    claimedLotIds: claimedLotIds(allocated, cover.lots),
    comingUpLots,
    artistNames,
    ...extras,
  };
  // Staff's still is read only when no sold work or coming-up highlight can fill the band.
  const sections = buildHomeSections(
    homeSellingNeedsStaffImage(sectionsSource)
      ? { ...sectionsSource, sellingStaffImage: await fetchHomeSellingStaffImage() }
      : sectionsSource,
  );

  const rail = sections.inThisSale ?? sections.highlightsFromNextSale ?? sections.topLotsOfSale;
  const jsonLdListFallback: HomeJsonLdListEntry[] =
    rail?.lots.map((lot) => ({ title: lot.title, href: lot.href })) ?? [];
  const upcomingSales = salesRows.slice(0, HOME_UPCOMING_LIMIT).map((row) => row.sale);

  return {
    homeState,
    hang,
    liveNow,
    cover,
    sections,
    jsonLdListFallback,
    upcomingSales,
    isAuthenticated,
    canParticipate: resolveViewerParticipation(session).canParticipateAsBuyer,
    watchedLotIds,
  };
});
