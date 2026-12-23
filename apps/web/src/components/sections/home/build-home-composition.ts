import "server-only";

import { getHomeCover, neutralHomeCover } from "@/components/sections/home/get-home-cover";
import {
  allocateHomePageLots,
  claimedBySlot,
  claimedLotIds,
  hangIsDrawn,
  homePinnedSaleIds,
  lotPoolSaleIds,
  placedPoolTrace,
  planComingUpPictureReads,
} from "@/components/sections/home/get-home-data.lot-pool";
import type {
  HomeComposition,
  HomeJsonLdListEntry,
} from "@/components/sections/home/get-home-data.types";
import { getHomeExtras } from "@/components/sections/home/get-home-extras";
import { getHomeHangSales } from "@/components/sections/home/get-home-hang";
import {
  fetchHomeSales,
  fetchHomeSellingStaffImage,
} from "@/components/sections/home/home-fetchers";
import { atgDisplaySale, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import { cachedResolveArtistNames } from "@/lib/data/artist-names.server";
import { buildHomeHang, hangSaleIds, planHomeHang } from "@/lib/hang/home-hang";
import { buildAlsoLive } from "@/lib/home-sections/also-live";
import {
  type HomeSectionsSource,
  buildHomeSections,
  homeSellingNeedsStaffImage,
} from "@/lib/home-sections/build-home-sections";
import { departmentKeyOf } from "@/lib/home-sections/departments";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import { notableOrder, soldOrder } from "@/lib/home-sections/lot-order";
import { type LotPoolTrace, pickLotPoolTraced } from "@/lib/home-sections/lot-pool";
import { lotIdsOf } from "@/lib/home-sections/sale-picture";
import { coverSaleIds } from "@/lib/marketing-cover/home-cover";
import type { SaleListRow } from "@/lib/sale-list-row";
import { type HomeSaleFacts, liveCardSaleIds, resolveHomeState } from "@auction/domain";
import { HANG_MAX_WORKS } from "@auction/marketing-ui/hang/hang-layout";
import { type Lot, SALE_HOME_PINS_MAX } from "@auction/types";

import { HOME_UPCOMING_LIMIT } from "@/components/sections/home/get-home-data.constants";
import { withPinnedSales } from "@/components/sections/home/with-pinned-sales";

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

/**
 * Everything the home page shows that does not depend on who is looking, as of `now`: the
 * public, anonymous reads, the home state, the cover, the hang, the lot allocation and the
 * sections. The public page and the staff preview both call it, so they cannot disagree. The
 * order of the reads matters (the state decides which lots are read, the allocation decides what
 * the sections get), so it moves as one piece. The trace records which place took each lot and
 * why the lots section took its lots.
 */
export async function buildHomeComposition(now: Date): Promise<HomeComposition> {
  let salesRows: SaleListRow[] = [];
  let pinnedRows: SaleListRow[] = [];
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
    console.error("[buildHomeComposition] data load failed", err);
  }
  // When the 12-sales read failed, pinned rows are not shown alone either: the page falls back
  // as if no sales were read.
  if (salesLoaded) {
    try {
      // A pinned sale past the 12 above is still read, so pins hold on a long calendar.
      pinnedRows = await fetchHomeSales({
        statuses: ["scheduled", "active"],
        pinned: true,
        limit: SALE_HOME_PINS_MAX,
      });
    } catch (err) {
      console.error("[buildHomeComposition] pinned sales load failed", err);
    }
  }
  try {
    // "The last 12 months" is the newest 12 ended sales within the results window: a cap on the
    // reads (one lot read per sale), generous at today's cadence of a sale or two a month.
    endedRows = await fetchHomeSales({ status: "ended", sort: "endDesc", limit: 12 });
  } catch (err) {
    console.error("[buildHomeComposition] ended sales load failed", err);
  }

  // A sale run on ATG is a LAX draft: read as upcoming, live or ended, so the home state and cover
  // lead with it like any other sale (bidding itself stays on ATG).
  const rows = [...withPinnedSales(salesRows, pinnedRows), ...endedRows].map((row) => ({
    ...row,
    sale: atgDisplaySale(row.sale, now),
    atgPhase: atgSalePhase(row.sale, now),
  }));
  const allSales = rows.map((row) => row.sale);
  const homeState = resolveHomeState({
    sales: rows.map(homeSaleFacts),
    now,
    pinnedSaleIds: homePinnedSaleIds(allSales),
  });

  // The selling band shows works sold in the newest sale with results.
  const sellingSaleId = homeState.sections.includes("selling")
    ? homeState.resultsBandSaleIds[0]
    : undefined;
  // The notable results rank the year's sold lots across the results band. When the cover's own
  // sale leads (recent results), its lots are already the hang and the top lots, so it is left out.
  const notableSaleIds = homeState.sections.includes("notableResults")
    ? homeState.resultsBandSaleIds.filter(
        (id) => homeState.state !== "recentResults" || id !== homeState.leadSaleId,
      )
    : [];
  // Read alongside the lots: the departments' categories also name each notable lot's department.
  const extrasRead = getHomeExtras(homeState.sections);
  const coverIds = coverSaleIds(homeState, allSales);
  const pageSaleIds = new Set([
    ...coverIds,
    ...hangSaleIds(homeState),
    ...liveCardSaleIds(homeState.liveSaleIds),
    ...(sellingSaleId ? [sellingSaleId] : []),
  ]);
  // The lots section draws from several sales; the Coming up rows read theirs for their pictures.
  // Both are read in the same parallel read as the rest.
  const poolSaleIds = lotPoolSaleIds(homeState, homePinnedSaleIds(allSales));
  const readForPage = new Set([...pageSaleIds, ...notableSaleIds]);
  const pictureSaleIds = planComingUpPictureReads(homeState, [...readForPage, ...poolSaleIds]);
  const sideSaleIds = new Set([
    ...pictureSaleIds,
    ...poolSaleIds.filter((id) => !readForPage.has(id)),
  ]);
  const loadedAll = await getHomeHangSales([...readForPage, ...sideSaleIds], rows);
  const extras = await extrasRead;
  // The sales read only for the Coming up pictures or the lots section stay out of the maps the other
  // sections draw from, so the departments' pictures and the cover see the same sales as before.
  const loaded = loadedAll.filter((entry) => !sideSaleIds.has(entry.sale.id));
  const sideLots = new Map(
    loadedAll
      .filter((entry) => sideSaleIds.has(entry.sale.id))
      .map((entry) => [entry.sale.id, showable(entry.lots)]),
  );
  const allLots = new Map(loaded.map((entry) => [entry.sale.id, showable(entry.lots)]));
  const lotsBySale = new Map([...allLots].filter(([id]) => pageSaleIds.has(id)));
  // With "Also live" rows the hang is not drawn, so it holds no lots back from the page.
  const hangPlan = hangIsDrawn(homeState, loaded, coverIds)
    ? planHomeHang(homeState, loaded)
    : null;
  // A failed read must not look like a quiet season: the cover then says nothing about any sale.
  const cover = salesLoaded
    ? await getHomeCover({ state: homeState, sales: rows, lotsBySale, now })
    : neutralHomeCover();

  const departmentOf = departmentKeyOf(extras.categories);
  const poolSales = poolSaleIds.flatMap((id) => {
    const sale = rows.find((row) => row.sale.id === id)?.sale;
    const lots = allLots.get(id) ?? sideLots.get(id);
    return sale && lots ? [{ sale, lots }] : [];
  });
  const leadLots = homeState.leadSaleId ? (lotsBySale.get(homeState.leadSaleId) ?? []) : [];

  // The sale-ranked results rail and the pooled lots section each have their own size.
  const railLimits = homeState.sections.includes("topLotsOfSale")
    ? HOME_SECTION_LIMITS.lotRail
    : HOME_SECTION_LIMITS.lotPool;

  // The pool's pick runs inside the allocation, which may run it twice; the last run is the page's.
  let poolTrace: LotPoolTrace | null = null;
  const allocated = allocateHomePageLots({
    heroLots: cover.lots,
    hangLots: hangPlan?.candidates ?? [],
    hangLimit: HANG_MAX_WORKS,
    // Results states rank their own sale's sold lots; the others pool lots from several sales.
    railLots: homeState.sections.includes("topLotsOfSale")
      ? soldOrder(leadLots)
      : (claimed) => {
          const picked = pickLotPoolTraced({ sales: poolSales, claimed, departmentOf });
          poolTrace = picked.trace;
          return picked.lots;
        },
    railLimit: railLimits.max,
    railMin: railLimits.min,
    railRow: railLimits.row,
    notableLots: notableOrder(
      notableSaleIds.flatMap((id) => allLots.get(id) ?? []),
      HOME_SECTION_LIMITS.notableResults.perDepartment,
      departmentOf,
    ),
    notableLimit: HOME_SECTION_LIMITS.notableResults.max,
    notableMin: HOME_SECTION_LIMITS.notableResults.min,
    notableRow: HOME_SECTION_LIMITS.notableResults.row,
  });
  const hang = buildHomeHang(hangPlan, allocated.hang, now);
  const placedLotIds = claimedLotIds(allocated, cover.lots);
  // Read after the lots sections, so a row's lead-lot picture is never a lot already shown.
  const alsoLive = buildAlsoLive(homeState, loaded, now, {
    coverSaleIds: coverIds,
    claimed: placedLotIds,
  });

  const artistNames = await cachedResolveArtistNames([
    ...allocated.rail.map((lot) => lot.artistId),
    ...allocated.notable.map((lot) => lot.artistId),
  ]);

  const sectionsSource: HomeSectionsSource = {
    state: homeState,
    now,
    rows,
    lotsBySale,
    placed: { rail: allocated.rail, notable: allocated.notable },
    claimedLotIds: new Set([
      ...placedLotIds,
      ...lotIdsOf(alsoLive?.rows.map((row) => row.picture) ?? []),
    ]),
    comingUpLots: sideLots,
    artistNames,
    ...extras,
  };
  // Staff's still is read only when no sold work or coming-up highlight can fill the band.
  const sections = buildHomeSections(
    homeSellingNeedsStaffImage(sectionsSource)
      ? { ...sectionsSource, sellingStaffImage: await fetchHomeSellingStaffImage() }
      : sectionsSource,
  );

  const rail = sections.bidNow ?? sections.highlights ?? sections.topLotsOfSale;
  const jsonLdListFallback: HomeJsonLdListEntry[] =
    rail?.lots.map((lot) => ({ title: lot.title, href: lot.href })) ?? [];
  const upcomingSales = salesRows.slice(0, HOME_UPCOMING_LIMIT).map((row) => row.sale);

  return {
    homeState,
    hang,
    alsoLive,
    cover,
    sections,
    jsonLdListFallback,
    upcomingSales,
    salesLoaded,
    trace: {
      reads: {
        sales: allSales,
        lots: new Map(loadedAll.map((entry) => [entry.sale.id, entry.lots])),
        coverSaleIds: coverIds,
        poolSaleIds,
        pinnedSaleIds: homePinnedSaleIds(allSales),
        featuredReadFailed: new Set(
          loadedAll.filter((entry) => entry.featuredReadFailed).map((entry) => entry.sale.id),
        ),
      },
      claimedBy: claimedBySlot(allocated, cover.lots),
      pool: poolTrace && placedPoolTrace(poolTrace, allocated.rail),
    },
  };
}
