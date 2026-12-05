import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import {
  type AtgSaleOwnershipSnapshot,
  atgLotMoveBlock,
  canPublishSaleOnLax,
  isSaleZoneFixedByAtg,
} from "@auction/types";
import { LotError } from "../lib/errors.js";

function saleOnAtgError(ownership: AtgSaleOwnershipSnapshot, blocked: string): LotError {
  const message =
    ownership.atgRemoteStatus === "published"
      ? `This sale is live on ATG. Close the ATG auction before you ${blocked}.`
      : `Lots in this sale sold on ATG, so you can't ${blocked}.`;
  return new LotError(message, 409, "sale_on_atg");
}

async function atgOwnedSale(
  reader: ISaleChannelReader | null | undefined,
  saleId: string,
): Promise<AtgSaleOwnershipSnapshot | null> {
  if (!reader) return null;
  const ownership = await reader.getSaleOwnership(saleId);
  return ownership?.sellingPlatform === "atg" ? ownership : null;
}

export async function assertCanPublishOnLax(
  reader: ISaleChannelReader | null | undefined,
  saleId: string,
): Promise<LotError | null> {
  if (!reader) return null;
  const ownership = await reader.getSaleOwnership(saleId);
  if (!ownership) return new LotError("Sale not found", 404);
  if (canPublishSaleOnLax(ownership.sellingPlatform)) return null;
  if (ownership.sellingPlatform === "atg") {
    return saleOnAtgError(ownership, "publish it on lax.bid");
  }
  return null;
}

/** Detach, move or delete: blocked only for lots with bids or sold on an ATG-owned sale. */
export async function assertLotMovableOnAtg(
  reader: ISaleChannelReader | null | undefined,
  lotId: string,
  fromSaleId: string | null,
): Promise<LotError | null> {
  if (!reader || !fromSaleId) return null;
  if (!(await atgOwnedSale(reader, fromSaleId))) return null;
  const lotState = await reader.getLotAtgState(lotId);
  if (!lotState.linked) return null;
  const block = atgLotMoveBlock(lotState);
  if (block === "sold") {
    return new LotError(
      "This lot sold on ATG, so it stays with this sale. Settle it through ATG.",
      409,
      "lot_on_atg",
    );
  }
  if (block === "bids") {
    return new LotError(
      "This lot has bids on ATG. Close the ATG auction before you move or remove it.",
      409,
      "lot_on_atg",
    );
  }
  return null;
}

export async function assertCanSoftDeleteSaleOnAtg(
  reader: ISaleChannelReader | null | undefined,
  saleId: string,
): Promise<LotError | null> {
  const ownership = await atgOwnedSale(reader, saleId);
  return ownership ? saleOnAtgError(ownership, "delete it in LAX") : null;
}

export async function assertCanCancelSaleOnAtg(
  reader: ISaleChannelReader | null | undefined,
  saleId: string,
): Promise<LotError | null> {
  const ownership = await atgOwnedSale(reader, saleId);
  return ownership ? saleOnAtgError(ownership, "cancel it in LAX") : null;
}

/**
 * ATG holds the sale's times in its zone from the first push, and an ATG sale stays a LAX draft,
 * so the draft-only zone lock does not cover it. Re-zoning would move the real start and end on
 * ATG. Refused while ATG has the auction, or while the sale is ATG-owned after it closed.
 */
export async function assertTimeZoneChangeableOnAtg(
  reader: ISaleChannelReader | null | undefined,
  saleId: string,
): Promise<LotError | null> {
  if (!reader) return null;
  const ownership = await reader.getSaleOwnership(saleId);
  if (!ownership) return null;
  const fixed = isSaleZoneFixedByAtg({
    remoteStatus: ownership.atgRemoteStatus,
    sellingPlatform: ownership.sellingPlatform,
  });
  if (!fixed) return null;
  return new LotError(
    "This sale is on ATG, which shows its times in the current time zone, so the zone can't change.",
    409,
    "sale_on_atg",
  );
}
