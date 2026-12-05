import type { AtgSaleOwnershipSnapshot, Sale } from "@auction/types";
import type { ISaleChannelReader } from "../interfaces/index.js";

/** One batched read of where each draft sale sells; other statuses are never looked up. */
export async function loadDraftOwnerships(
  reader: Pick<ISaleChannelReader, "getSaleOwnerships"> | null | undefined,
  sales: ReadonlyArray<Pick<Sale, "id" | "status">>,
): Promise<Map<string, AtgSaleOwnershipSnapshot>> {
  const draftIds = sales.filter((s) => s.status === "draft").map((s) => s.id);
  if (!reader || draftIds.length === 0) return new Map();
  return reader.getSaleOwnerships(draftIds);
}

/** ATG has reported every lot it was sent as ended (false when no lot was sent). */
export function isAtgBiddingClosed(
  owned: Pick<AtgSaleOwnershipSnapshot, "atgLotCount" | "atgEndedLotCount">,
): boolean {
  return owned.atgLotCount > 0 && owned.atgEndedLotCount >= owned.atgLotCount;
}
