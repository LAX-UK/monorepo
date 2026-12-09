import { LOT_ADD_BLOCKED_MESSAGE, canAddLotToSale } from "@auction/domain";
import type { CreateLotInput, Lot, Sale } from "@auction/types";
import { saleModeAuctionTypeViolation } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { LotError } from "../../lib/errors.js";
import { mergeSaleTimingIntoPatch, resolveLotTimingForSale } from "../../lib/lot-sale-timing.js";
import type { LotServiceDeps } from "./lot-types.js";

export { SALE_STATUSES_ALLOWING_LOT_ADD } from "@auction/domain";

export async function applySaleTimingPolicyToInput(
  deps: LotServiceDeps,
  saleId: string | null,
  input: Pick<CreateLotInput, "startTime" | "endTime"> & Partial<CreateLotInput>,
): Promise<Result<{ input: CreateLotInput; sale: Sale | null }, LotError>> {
  if (saleId == null) {
    return ok({ input: input as CreateLotInput, sale: null });
  }
  if (!deps.saleRepo) {
    return err(new LotError("Sale repository not configured", 500));
  }
  const sale = await deps.saleRepo.findById(saleId);
  if (!sale) {
    return err(new LotError("Sale not found", 404));
  }
  if (!canAddLotToSale(sale)) {
    return err(new LotError(LOT_ADD_BLOCKED_MESSAGE));
  }
  const formatViolation = input.auctionType
    ? saleModeAuctionTypeViolation(sale.deliveryMode, input.auctionType)
    : null;
  if (formatViolation) {
    return err(new LotError(formatViolation, 422));
  }
  const resolved = resolveLotTimingForSale(sale, input.startTime, input.endTime);
  if (!resolved.ok) {
    return err(new LotError(resolved.message, 400));
  }
  return ok({
    input: {
      ...(input as CreateLotInput),
      startTime: resolved.startTime,
      endTime: resolved.endTime,
    },
    sale,
  });
}

export async function applySaleTimingPolicyToLot(
  deps: LotServiceDeps,
  lot: Lot,
  patch: Partial<CreateLotInput>,
): Promise<Result<Partial<CreateLotInput>, LotError>> {
  const saleId = patch.saleId !== undefined ? patch.saleId : lot.saleId;
  if (saleId == null) {
    return ok(patch);
  }
  if (!deps.saleRepo) {
    return err(new LotError("Sale repository not configured", 500));
  }
  const sale = await deps.saleRepo.findById(saleId);
  if (!sale) {
    return err(new LotError("Sale not found", 404));
  }
  // Only a changed type or sale is checked, so an existing lot can still be edited otherwise.
  const formatChanged =
    (patch.auctionType !== undefined && patch.auctionType !== lot.auctionType) ||
    saleId !== lot.saleId;
  const formatViolation = formatChanged
    ? saleModeAuctionTypeViolation(sale.deliveryMode, patch.auctionType ?? lot.auctionType)
    : null;
  if (formatViolation) {
    return err(new LotError(formatViolation, 422));
  }
  const lotStart = patch.startTime ?? lot.startTime;
  const lotEnd = patch.endTime ?? lot.endTime;
  const resolved = resolveLotTimingForSale(sale, lotStart, lotEnd);
  if (!resolved.ok) {
    return err(new LotError(resolved.message, 400));
  }
  return ok(mergeSaleTimingIntoPatch(sale, lot, patch, resolved));
}
