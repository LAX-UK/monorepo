import { getBrowserHc } from "@/lib/data/http/hc-browser";
import { parseLotDetail } from "@/lib/data/http/parse";
import type { LotQuickLookEnrichment } from "./enrichment-types";
import { lotQuickLookEnrichmentFromLot } from "./lot-quick-look-enrichment";
import type { LotQuickLookVM } from "./types";

export type { LotQuickLookEnrichment } from "./enrichment-types";

/** Background fetch for extra images, medium, and pricing when absent on the card VM. */
export async function fetchLotQuickLookEnrichment(
  lotId: string,
): Promise<LotQuickLookEnrichment | null> {
  try {
    const res = await getBrowserHc().lots[":id"].$get({ param: { id: lotId } });
    if (!res.ok) return null;
    const body = (await res.json()) as { data: unknown };
    const lot = parseLotDetail(body.data);
    const artist = await fetchArtistName(lot.artistId);
    return { ...lotQuickLookEnrichmentFromLot(lot), ...(artist ? { artist } : {}) };
  } catch {
    return null;
  }
}

/**
 * The lot read names its artist by id only, so the name comes from the artist's public read. A
 * lot with no artist, or a read that fails, leaves the caption without "by Artist".
 */
async function fetchArtistName(artistId: string | null | undefined): Promise<string | null> {
  if (!artistId) return null;
  try {
    const res = await getBrowserHc().artists[":id"].$get({ param: { id: artistId } });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { displayName?: string | null } };
    return body.data?.displayName?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * The quick look without any result: no sold / not sold, no result pending, no sold-for figure.
 * An ended lot's own read is the result, so what the opener said before is dropped, never merged.
 */
function withoutResult(vm: LotQuickLookVM): LotQuickLookVM {
  const { hasWinner: _hasWinner, resultPending: _resultPending, ...rest } = vm;
  if (!rest.price?.soldForWithPremium) return rest;
  const { soldForWithPremium: _soldFor, ...price } = rest.price;
  return { ...rest, price };
}

export function mergeLotQuickLookEnrichment(
  vm: LotQuickLookVM,
  enrichment: LotQuickLookEnrichment | null,
): LotQuickLookVM {
  if (!enrichment) return vm;
  // A real status replaces the placeholder: the quick look states it from here on.
  const { pending: _pending, ...known } = vm;
  const base = enrichment.status ? known : vm;
  return {
    ...(enrichment.status === "ended" ? withoutResult(base) : base),
    // A lot run on ATG keeps the status its card showed: the lot's own read holds LAX's draft.
    ...(enrichment.status && !vm.external ? { status: enrichment.status } : {}),
    ...(enrichment.startTime ? { startTime: enrichment.startTime } : {}),
    ...(enrichment.endTime ? { endTime: enrichment.endTime } : {}),
    ...(enrichment.timeZone ? { timeZone: enrichment.timeZone } : {}),
    // The opener's own artist stands; the enrichment only fills one in.
    ...(!vm.artist && enrichment.artist ? { artist: enrichment.artist } : {}),
    ...(enrichment.medium ? { medium: enrichment.medium } : {}),
    ...(enrichment.images?.length ? { images: enrichment.images } : {}),
    ...(!vm.estimateValue && enrichment.estimateValue
      ? { estimateLabel: enrichment.estimateLabel, estimateValue: enrichment.estimateValue }
      : {}),
    ...(enrichment.currentBidLabel
      ? {
          currentBidLabel: enrichment.currentBidLabel,
          currentBidValue: enrichment.currentBidValue,
        }
      : {}),
    ...(enrichment.minNextBidLabel
      ? {
          minNextBidLabel: enrichment.minNextBidLabel,
          minNextBidValue: enrichment.minNextBidValue,
        }
      : {}),
    ...(enrichment.dimensions ? { dimensions: enrichment.dimensions } : {}),
    ...(enrichment.price ? { price: enrichment.price } : {}),
    ...(enrichment.hasWinner !== undefined ? { hasWinner: enrichment.hasWinner } : {}),
    ...(enrichment.resultPending ? { resultPending: enrichment.resultPending } : {}),
    ...(enrichment.buyersPremiumHint ? { buyersPremiumHint: enrichment.buyersPremiumHint } : {}),
  };
}
