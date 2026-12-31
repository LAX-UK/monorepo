import { atgDisplayListLot, atgPublicSale } from "@/lib/catalog/atg-catalog-display";
import { parseGalleryImages } from "@/lib/data/http/gallery-image.schema";
import { parseLot, parseSale } from "@/lib/data/http/parse";
import type { SaleResultTopLot, SaleResultsSummary } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

/** Public catalogue sales list row: sale metadata + preview lots + total lot count. */
export type SaleListRow = {
  sale: Sale;
  lots: Lot[];
  lotCount: number;
  /** Results of an ended sale: finalising, or final with figures. Absent before the sale ends. */
  resultsSummary?: SaleResultsSummary | null;
};

/**
 * The API's `lotCount`. The preview array is capped and is never a count, so a missing or invalid
 * value is an error rather than a plausible wrong number.
 */
export function readSaleLotCount(lotCount: unknown): number {
  const n = lotCount == null ? Number.NaN : Number(lotCount);
  if (!Number.isInteger(n) || n < 0) throw new Error("Sale list row has no valid lotCount");
  return n;
}

/** Card, grid, agenda and related rail copy: "1 lot" | "10 lots". */
export function formatSaleLotsLabel(count: number): string {
  return `${count} lot${count === 1 ? "" : "s"}`;
}

/** "1 withdrawn", beside a lot total that leaves withdrawn lots out; null when none are. */
export function formatWithdrawnNote(count: number): string | null {
  return count > 0 ? `${count} withdrawn` : null;
}

/** A sale's lot total for people: the lots on offer, with any withdrawn ones named beside them. */
export function formatSaleLotTotalLabel(offered: number, withdrawn: number): string {
  if (offered === 0 && withdrawn > 0) {
    return `${withdrawn} withdrawn lot${withdrawn === 1 ? "" : "s"}`;
  }
  return [formatSaleLotsLabel(offered), formatWithdrawnNote(withdrawn)].filter(Boolean).join(" · ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** One of the summary's top lots; a row with no id is dropped rather than guessed. */
function parseTopLot(raw: unknown): SaleResultTopLot | null {
  if (!isRecord(raw) || typeof raw.lotId !== "string" || raw.lotId === "") return null;
  const price = isRecord(raw.price) ? raw.price : null;
  const imageAssets = parseGalleryImages(raw.imageAssets);
  return {
    lotId: raw.lotId,
    lotNumber: typeof raw.lotNumber === "number" ? raw.lotNumber : null,
    title: typeof raw.title === "string" ? raw.title : "",
    images: Array.isArray(raw.images)
      ? raw.images.filter((src): src is string => typeof src === "string")
      : [],
    ...(imageAssets ? { imageAssets } : {}),
    // Null stays null: a lot of a sale run on ATG has no LAX price.
    price:
      price && typeof price.amountMinor === "number"
        ? {
            amountMinor: price.amountMinor,
            currency: typeof price.currency === "string" ? price.currency : "GBP",
          }
        : null,
  };
}

/** Read the API's `resultsSummary`; anything that is not a known shape is treated as absent. */
export function parseResultsSummary(raw: unknown): SaleResultsSummary | null {
  if (!isRecord(raw)) return null;
  if (raw.state === "finalising") {
    return { state: "finalising", pendingLotCount: Number(raw.pendingLotCount ?? 0) };
  }
  if (raw.state !== "final") return null;
  // Without a close time or currency the figures cannot be shown honestly.
  if (typeof raw.endedAt !== "string" || raw.endedAt === "") return null;
  if (typeof raw.currency !== "string" || raw.currency === "") return null;
  const top =
    isRecord(raw.topLot) && typeof raw.topLot.lotId === "string" && raw.topLot.lotId !== ""
      ? raw.topLot
      : null;
  return {
    state: "final",
    lotCount: Number(raw.lotCount ?? 0),
    soldCount: Number(raw.soldCount ?? 0),
    currency: raw.currency,
    // Null stays null: a sale run on ATG has no LAX-priced total, which is not "£0".
    totalWithPremium: raw.totalWithPremium == null ? null : String(raw.totalWithPremium),
    topLot: top
      ? { lotId: String(top.lotId ?? ""), priceWithPremium: String(top.priceWithPremium ?? "0") }
      : null,
    // Older payloads carry neither field: no lots listed, and not an ATG sale.
    topLots: Array.isArray(raw.topLots)
      ? raw.topLots.map(parseTopLot).filter((lot): lot is SaleResultTopLot => lot !== null)
      : [],
    soldAtLaxAuctions: raw.soldAtLaxAuctions === true,
    endedAt: raw.endedAt,
  };
}

/** Parse one row from `GET /sales` list payload. */
export function parseSaleListRowApiPayload(row: unknown): SaleListRow {
  const o = row as {
    sale: unknown;
    lots?: unknown[];
    lotCount?: unknown;
    resultsSummary?: unknown;
  };
  // Preview lots of a sale run on ATG are LAX drafts tagged with their ATG state. Read them by
  // display status here, once, so every consumer (home, menu, rows) sees them as public lots.
  const lots = (o.lots ?? []).map((raw) => atgDisplayListLot(parseLot(raw)));
  return {
    sale: atgPublicSale(parseSale(o.sale)),
    lots,
    lotCount: readSaleLotCount(o.lotCount),
    resultsSummary: parseResultsSummary(o.resultsSummary),
  };
}

/** Test / legacy helper when only sale + preview lots are available. */
export function saleListRow(sale: Sale, lots: Lot[], lotCount?: number): SaleListRow {
  return { sale, lots, lotCount: lotCount ?? lots.length };
}
