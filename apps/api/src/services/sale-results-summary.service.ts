import {
  type SaleResultLot,
  type SaleResultTopLot,
  type SaleResultsSummary,
  minorUnitsToMoneyString,
  parseMoneyToMinorUnits,
  saleHasResultsPhase,
  summariseSaleResults,
} from "@auction/domain";
import type {
  IInvoicedSalePriceReader,
  ISaleChannelReader,
  ISaleResultLotsReader,
  InvoicedSalePrice,
  SaleResultLotRow,
} from "@auction/persistence/interfaces";
import type { AtgLotPublicResult, Sale } from "@auction/types";
import { resolveBuyerPremium } from "@auction/validators";
import { presentLotsImages } from "../lib/media-presenters.js";
import type { IMediaAssetEnricher } from "./interfaces/media-asset-enricher.js";
import type { IMediaUrlResolver } from "./interfaces/media-url-resolver.js";

/** What list and detail reads need to attach results to sales. */
export interface ISaleResultsSummaryService {
  /**
   * Results for the sales that have reached their results phase, keyed by sale id. Sales that
   * have not (or that have no external-state context) are absent, so callers pay nothing for them.
   * The sales must already carry `sellingPlatform` and `atgAuctionState`.
   */
  summarise(sales: readonly Sale[]): Promise<Map<string, SaleResultsSummary>>;
}

function externalState(sale: Sale): "live" | "ended" | null {
  return sale.sellingPlatform === "atg" ? (sale.atgAuctionState ?? null) : null;
}

/**
 * A sold lot's price with the premium: what its invoice charged once raised, else what the
 * resolver charges now.
 */
function withPremiumFor(sale: Sale, invoiced: ReadonlyMap<string, InvoicedSalePrice>) {
  return (lot: SaleResultLot & { premiumRate: string | null }): string => {
    const sold = invoiced.get(lot.id);
    if (sold) return minorUnitsToMoneyString(BigInt(sold.hammerPence + sold.premiumPence));
    const { policy } = resolveBuyerPremium({ lotRate: lot.premiumRate, sale });
    const hammer = parseMoneyToMinorUnits(lot.currentPrice);
    const premium = parseMoneyToMinorUnits(policy.computePremiumMajor(lot.currentPrice));
    return minorUnitsToMoneyString(hammer + premium);
  };
}

function toResultLot(
  row: SaleResultLotRow,
  external: boolean,
  soldExternally: ReadonlySet<string>,
): SaleResultLot & { premiumRate: string | null } {
  return {
    id: row.id,
    lotNumber: row.lotNumber,
    title: row.title,
    images: row.images,
    status: row.status,
    currentPrice: row.currentPrice,
    hasWinner: row.hasWinner,
    resultPending: row.resultPending,
    endTime: row.endTime,
    extendedUntil: row.extendedUntil,
    external,
    externalSold: external && soldExternally.has(row.id),
    premiumRate: row.buyerPremiumRate,
  };
}

export class SaleResultsSummaryService implements ISaleResultsSummaryService {
  constructor(
    private readonly lots: ISaleResultLotsReader,
    private readonly channel: Pick<ISaleChannelReader, "getLotResults"> | null,
    private readonly invoicedPrices: IInvoicedSalePriceReader | null = null,
    private readonly now: () => Date = () => new Date(),
    /** Resolve the top lots' pictures to the addresses and measured assets lot previews carry. */
    private readonly mediaUrlResolver?: IMediaUrlResolver,
    private readonly mediaAssetEnricher?: IMediaAssetEnricher,
  ) {}

  async summarise(sales: readonly Sale[]): Promise<Map<string, SaleResultsSummary>> {
    const due = sales.filter((s) =>
      saleHasResultsPhase({ status: s.status, externalState: externalState(s) }),
    );
    const out = new Map<string, SaleResultsSummary>();
    if (due.length === 0) return out;

    const rowsBySale = await this.lots.listBySaleIds(due.map((s) => s.id));
    const invoiced = await this.invoicedPricesOf([...rowsBySale.values()].flat());
    const now = this.now();
    const atg = await this.atgResults(due);
    const sold = new Set([...atg].filter(([, r]) => r.outcome === "sold").map(([id]) => id));
    for (const sale of due) {
      const state = externalState(sale);
      // A sale run on ATG counts only the lots with an ATG link: the same lots the sale's own
      // `atgLotCount` and `atgSoldLotCount` count, so every page agrees. Withdrawn lots and lots
      // never sent to ATG are not part of its result.
      const rows = (rowsBySale.get(sale.id) ?? []).filter(
        (row) => state === null || atg.has(row.id),
      );
      const lots = rows.map((row) => toResultLot(row, state !== null, sold));
      const summary = summariseSaleResults({
        sale: {
          status: sale.status,
          endTime: sale.endTime,
          externalState: state,
          externalResultsLanded: lots.some((lot) => lot.externalSold),
        },
        lots,
        now,
        withPremium: withPremiumFor(sale, invoiced),
      });
      if (summary) out.set(sale.id, summary);
    }
    return this.withTopLotImages(out);
  }

  /** Presents the top lots' pictures of every summary together: one resolve for all sales. */
  private async withTopLotImages(
    summaries: Map<string, SaleResultsSummary>,
  ): Promise<Map<string, SaleResultsSummary>> {
    if (!this.mediaUrlResolver && !this.mediaAssetEnricher) return summaries;
    const owners = [...summaries].flatMap(([saleId, s]) =>
      s.state === "final" ? s.topLots.map(() => saleId) : [],
    );
    const flat = [...summaries.values()].flatMap((s) => (s.state === "final" ? s.topLots : []));
    const presented = await presentLotsImages(this.mediaUrlResolver, flat, this.mediaAssetEnricher);
    const bySale = new Map<string, SaleResultTopLot[]>();
    presented.forEach((lot, i) => {
      const saleId = owners[i] as string;
      bySale.set(saleId, [...(bySale.get(saleId) ?? []), lot]);
    });
    return new Map(
      [...summaries].map(([saleId, s]) => [
        saleId,
        s.state === "final" ? { ...s, topLots: bySale.get(saleId) ?? [] } : s,
      ]),
    );
  }

  /** Where each lot of the closed ATG sales stands on ATG, in one read; lots never sent are absent. */
  private async atgResults(
    sales: readonly Sale[],
  ): Promise<ReadonlyMap<string, AtgLotPublicResult>> {
    const ended = sales.filter((s) => externalState(s) === "ended").map((s) => s.id);
    if (!this.channel || ended.length === 0) return new Map();
    return this.channel.getLotResults(ended);
  }

  /** The invoices of every sold lot across the sales, in one read. */
  private async invoicedPricesOf(rows: readonly SaleResultLotRow[]) {
    const sold = rows.filter((r) => r.status === "ended" && r.hasWinner && !r.resultPending);
    if (!this.invoicedPrices || sold.length === 0) return new Map<string, InvoicedSalePrice>();
    return this.invoicedPrices.findInvoicedSalePrices(sold.map((r) => r.id));
  }
}
