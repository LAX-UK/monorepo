import type { SaleResultsSummary, SaleStaffRead } from "@auction/domain";
import type {
  IInvoicedSalePriceReader,
  ILotRepository,
  IPublicLotResultReader,
  ISaleChannelReader,
  ISaleRepository,
  ISaleroomRunningReader,
} from "@auction/persistence/interfaces";
import type { LotSummary, Sale, StaffRoles } from "@auction/types";
import {
  isPublicCatalogLot,
  isPublicCatalogSale,
  resolvePublicSaleListFilter,
  viewerCanSeeNonPublicCatalog,
} from "@auction/validators";
import { withInvoicedSalePrices } from "../lib/invoiced-sale-prices.js";
import { maskLotForPublicView } from "../lib/lot-public-view.js";
import { mapLotToSummary } from "../lib/mappers.js";
import { presentSalesWithLotsImages } from "../lib/media-presenters.js";
import type { ReadableLot } from "../lib/public-lot-parties.js";
import { presentLotsForPublic } from "../lib/public-lot-result.js";
import { topLotsOf, withTopLots } from "../lib/results-summary-top-lots.js";
import type { MediaAssetEnricher } from "./media-asset-enricher.js";
import type { MediaUrlResolver } from "./media-url-resolver.js";
import type { ISaleResultsSummaryService } from "./sale-results-summary.service.js";
import { withRoomSessions } from "./sale-room-session-tag.js";
import {
  applySellingPlatforms,
  loadDraftOwnerships,
  withAtgLotsOfSales,
} from "./sale-selling-platform.js";
import type { ISaleStaffStateFactsService } from "./sale-staff-state-facts.service.js";

const PREVIEW_LOTS_PER_SALE = 4;

const spreadStaff = (staff: SaleStaffRead | undefined) => (staff ? { staff } : {});

export type SaleListItem = {
  sale: Sale;
  lotCount: number;
  previewLots: LotSummary[];
  /** Results once the sale has ended (or is finalising); `null` before that. */
  resultsSummary: SaleResultsSummary | null;
  /** What the staff state rule reads of the sale. Staff reads only; never on a public read. */
  staff?: SaleStaffRead;
};

export interface ISaleListReadService {
  staffReadOf(
    sale: Pick<Sale, "id" | "status" | "startTime" | "endTime">,
  ): Promise<SaleStaffRead | undefined>;
  listForPublicApi(
    filter: Parameters<ISaleRepository["list"]>[0],
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{ data: SaleListItem[] }>;
}

export class SaleListReadService implements ISaleListReadService {
  constructor(
    private readonly saleRepo: ISaleRepository,
    private readonly lotRepo: ILotRepository,
    private readonly catalogueMediaUrlResolver: MediaUrlResolver,
    private readonly mediaAssetEnricher: MediaAssetEnricher,
    private readonly saleChannelReader: Pick<
      ISaleChannelReader,
      "getSaleOwnerships" | "getLotResults"
    > | null = null,
    private readonly resultsSummaries: ISaleResultsSummaryService | null = null,
    /** Lots whose result is still open; the public preview shows only that they ended. */
    private readonly publicLotResults: IPublicLotResultReader | null = null,
    /** Sold lots show what their invoice charged. */
    private readonly invoicedSalePrices: IInvoicedSalePriceReader | null = null,
    /** Builds the staff state facts for a staff read. */
    private readonly staffStateFacts: ISaleStaffStateFactsService | null = null,
    /** Tells a sale running in the room from one whose close has stalled. Unset: no tag. */
    private readonly roomSessions: ISaleroomRunningReader | null = null,
  ) {}

  /** The staff state facts of one sale, by the same build as a list row, so the two never differ. */
  async staffReadOf(
    sale: Pick<Sale, "id" | "status" | "startTime" | "endTime">,
  ): Promise<SaleStaffRead | undefined> {
    if (!this.staffStateFacts) return undefined;
    const ownerships = await loadDraftOwnerships(this.saleChannelReader, [sale]);
    return (await this.staffStateFacts.forSales([sale], ownerships)).get(sale.id);
  }

  /** The sale with `inRoomNow` set when its saleroom session is running, as a list row carries it. */
  async withRoomSession<T extends Sale>(sale: T): Promise<T> {
    const [tagged] = await withRoomSessions(this.roomSessions, [sale]);
    return tagged ?? sale;
  }

  async listForPublicApi(
    filter: Parameters<ISaleRepository["list"]>[0],
    viewer?: { role?: string | undefined; staffRoles?: StaffRoles | undefined },
  ): Promise<{ data: SaleListItem[] }> {
    const canPreview = viewerCanSeeNonPublicCatalog(viewer?.role, viewer?.staffRoles);
    const resolved = resolvePublicSaleListFilter({
      status: filter.status,
      statuses: filter.statuses,
      viewerCanSeeNonPublic: canPreview,
    });
    // No status can be shown to this viewer: read nothing rather than every status.
    if (resolved.statuses?.length === 0) return { data: [] };
    const queryFilter = {
      ...filter,
      ...(resolved.statuses !== undefined
        ? { statuses: resolved.statuses, status: undefined }
        : resolved.status !== undefined
          ? { status: resolved.status, statuses: undefined }
          : {}),
      // The staff state buckets include drafts, so only staff may filter by them.
      // A list of real results (`excludeTestSales`) leaves them out for staff too.
      ...(!canPreview || filter.excludeTestSales ? { excludeCancelledByWithdrawal: true } : {}),
      ...(canPreview
        ? // Staff search the ATG ids and department name too; the public finds a sale by title.
          { searchStaffFields: true }
        : {
            includeAtgOwnedDrafts: true,
            excludeTestSales: true,
            staffState: undefined,
            saleIds: undefined,
          }),
    };

    const listed = await this.saleRepo.list(queryFilter);
    // One ownership read serves the platform tags and, for staff, the state facts.
    const ownerships = await loadDraftOwnerships(this.saleChannelReader, listed);
    const sales = await withRoomSessions(
      this.roomSessions,
      applySellingPlatforms(ownerships, listed),
    );
    if (sales.length === 0) return { data: [] };
    const staffReads =
      canPreview && this.staffStateFacts
        ? await this.staffStateFacts.forSales(sales, ownerships)
        : null;

    const saleIds = sales.map((s) => s.id);
    const visibilityOpts = canPreview ? undefined : { publicOnly: true as const };
    const [lotCounts, foundPreviewLots] = await Promise.all([
      this.lotRepo.countLotsBySaleIds(saleIds, visibilityOpts),
      this.lotRepo.findPreviewLotsBySaleIds(saleIds, PREVIEW_LOTS_PER_SALE, visibilityOpts),
    ]);
    // Staff see the real buyer and price; everyone else sees an open result as "ended".
    const saleById = new Map(sales.map((s) => [s.id, s]));
    const previewLots = await withAtgLotsOfSales(
      this.saleChannelReader,
      sales,
      await withInvoicedSalePrices(
        this.invoicedSalePrices,
        canPreview
          ? foundPreviewLots
          : await presentLotsForPublic(this.publicLotResults, foundPreviewLots),
        (lot) => (lot.saleId ? (saleById.get(lot.saleId) ?? null) : null),
      ),
    );

    const previewsBySale = new Map<string, ReadableLot[]>();
    for (const lot of previewLots) {
      if (!lot.saleId) continue;
      const arr = previewsBySale.get(lot.saleId) ?? [];
      arr.push(lot);
      previewsBySale.set(lot.saleId, arr);
    }

    // Results come first so the top lots' pictures join the one batch with the previews.
    const visible = sales.filter((sale) => canPreview || isPublicCatalogSale(sale));
    const summaries = await (this.resultsSummaries?.summarise(visible) ??
      new Map<string, SaleResultsSummary>());
    const rows = visible.map((sale) => ({
      sale,
      lots: previewsBySale.get(sale.id) ?? [],
      extras: topLotsOf(summaries.get(sale.id)),
    }));

    const presented = await presentSalesWithLotsImages(
      this.catalogueMediaUrlResolver,
      rows,
      this.mediaAssetEnricher,
    );

    const data = presented.map(({ sale, lots, extras }) => {
      const visibleLots = canPreview ? lots : lots.filter((lot) => isPublicCatalogLot(lot, sale));
      return {
        sale,
        // A sale with no lots has no entry in the grouped count. The preview is capped and is
        // never a count.
        lotCount: lotCounts.get(sale.id) ?? 0,
        // Same mask as lot detail and the dashboard: an open sealed lot shows its starting price
        // to everyone without staff pricing access; staff keep the real price.
        previewLots: visibleLots.map((lot) =>
          mapLotToSummary(maskLotForPublicView(lot, viewer?.role, viewer?.staffRoles)),
        ),
        resultsSummary: withTopLots(summaries.get(sale.id) ?? null, extras ?? []),
        ...spreadStaff(staffReads?.get(sale.id)),
      };
    });

    return { data };
  }
}
