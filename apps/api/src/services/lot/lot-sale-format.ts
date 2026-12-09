import type { CreateLotInput, Lot, Sale } from "@auction/types";
import { type LotFormatPlacement, lotFormatChangeViolation } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { LotError } from "../../lib/errors.js";
import type { LotServiceDeps } from "./lot-types.js";

/** Refuses a lot format that the delivery mode of the sale does not allow (onsite and hybrid sell at the hammer). */
export function assertLotFormatAllowedInSale(
  sale: Pick<Sale, "deliveryMode">,
  before: LotFormatPlacement | null,
  next: LotFormatPlacement,
): Result<void, LotError> {
  const violation = lotFormatChangeViolation({ mode: sale.deliveryMode, before, next });
  return violation ? err(new LotError(violation, 422)) : ok(undefined);
}

/**
 * The same check for an edit. The sale is read only when the edit changes the type or the sale of
 * the lot, so an unrelated edit of a lot that is already in the wrong format still saves.
 */
export async function assertLotFormatAllowedOnUpdate(
  deps: LotServiceDeps,
  lot: Lot,
  patch: Partial<CreateLotInput>,
): Promise<Result<void, LotError>> {
  const before = { auctionType: lot.auctionType, saleId: lot.saleId };
  const next = {
    auctionType: patch.auctionType ?? lot.auctionType,
    saleId: patch.saleId !== undefined ? patch.saleId : lot.saleId,
  };
  const changed = before.auctionType !== next.auctionType || before.saleId !== next.saleId;
  if (!changed || next.saleId == null) return ok(undefined);
  if (!deps.saleRepo) return err(new LotError("Sale repository not configured", 500));
  const sale = await deps.saleRepo.findById(next.saleId);
  if (!sale) return err(new LotError("Sale not found", 404));
  return assertLotFormatAllowedInSale(sale, before, next);
}
