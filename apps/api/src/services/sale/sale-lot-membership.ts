import {
  LOT_ADD_BLOCKED_MESSAGE,
  canAddLotToSale,
  canAttachLotToSale,
  canDetachLotFromSale,
} from "@auction/domain";
import type { CreateLotInput, Lot, Sale, StaffRoles } from "@auction/types";
import { normalizeUserRoleOrClient } from "@auction/types";
import type { CreateNestedLotForSaleInput } from "@auction/validators";
import {
  englishOnlyAdminLotAuctionTypeViolation,
  saleModeAuctionTypeViolation,
} from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import type { LotAttachedToSalePayload } from "../../domain/lot-events.js";
import { canManageCatalogue } from "../../lib/catalogue-auth.js";
import {
  emergencyAddPublishFailedError,
  resolveLotNumberForEmergencyAdd,
  rollbackFailedEmergencyLotAdd,
} from "../../lib/emergency-lot-add.js";
import { type AuthzError, LotError, missingCatalogueCapabilityError } from "../../lib/errors.js";
import { resolveLotTimingForSale } from "../../lib/lot-sale-timing.js";
import { publishSingleLot } from "../../lib/publish-single-lot.js";
import { assertLotMovableOnAtg } from "../sale-channel-guards.js";
import { publishSingleLotDeps, recordLotLifecycle, txRepos } from "./sale-mutation-context.js";
import { mapSaleAddLotDbError } from "./sale-status-policy.js";
import type { SaleServiceDeps } from "./sale-types.js";

export async function addLotToSale(
  deps: SaleServiceDeps,
  userRole: string,
  saleId: string,
  row: CreateNestedLotForSaleInput,
  userStaffRoles?: StaffRoles | undefined,
): Promise<Result<Lot, LotError | AuthzError>> {
  const role = normalizeUserRoleOrClient(userRole);
  const staff = userStaffRoles;
  if (!canManageCatalogue(role, staff)) {
    return err(
      missingCatalogueCapabilityError(
        "Only staff with auction.manage or catalogue.write can add lots to a sale",
        role,
        staff,
      ),
    );
  }
  try {
    const { created, sale } =
      deps.transactionRunner && deps.lotLifecycleRecording && deps.repoFactory
        ? await deps.transactionRunner.runInTransaction(async (tx) => {
            // The sale row lock first: numbering and the "sale still takes lots" check are made
            // against what is committed, so a concurrent attach, add or publish is seen.
            const repos = txRepos(deps, tx);
            const locked = await repos.sale.findByIdForUpdate(saleId);
            const plan = await planNewLot(deps, locked, saleId, row, (id) =>
              repos.lot.findBySaleId(id),
            );
            const lot = await repos.lot.create(plan.createFields);
            await deps.lotLifecycleRecording?.recordCreated(tx, {
              lot,
              source: plan.createdSource,
            });
            return { created: lot, sale: plan.sale };
          })
        : await addLotWithoutTransaction(deps, saleId, row);
    if (sale.status !== "draft") {
      const published = await publishSingleLot({ lot: created, sale }, publishSingleLotDeps(deps));
      if (published.isErr()) {
        await rollbackFailedEmergencyLotAdd(created, publishSingleLotDeps(deps));
        return err(emergencyAddPublishFailedError(published.error, created.id, true));
      }
      return ok(published.value);
    }
    return ok(created);
  } catch (e) {
    if (e instanceof LotError) return err(e);
    const mapped = mapSaleAddLotDbError(e);
    if (mapped) return err(mapped);
    throw e;
  }
}

type NewLotPlan = {
  sale: Sale;
  createdSource: "sale_create" | "emergency_add";
  createFields: CreateLotInput;
};

async function addLotWithoutTransaction(
  deps: SaleServiceDeps,
  saleId: string,
  row: CreateNestedLotForSaleInput,
): Promise<{ created: Lot; sale: Sale }> {
  const sale = await deps.saleRepo.findById(saleId);
  const plan = await planNewLot(deps, sale, saleId, row, (id) => deps.lotRepo.findBySaleId(id));
  const created = await deps.lotRepo.create(plan.createFields);
  await recordLotLifecycle(deps, async (tx) => {
    await deps.lotLifecycleRecording?.recordCreated(tx, {
      lot: created,
      source: plan.createdSource,
    });
  });
  return { created, sale: plan.sale };
}

/** Checks the sale as it is now and works out the new lot's timing and number; throws a `LotError` when it cannot be added. */
async function planNewLot(
  deps: SaleServiceDeps,
  sale: Sale | null,
  saleId: string,
  row: CreateNestedLotForSaleInput,
  findLotsInSale: (saleId: string) => Promise<Lot[]>,
): Promise<NewLotPlan> {
  if (!sale) throw new LotError("Sale not found", 404);
  if (!canAddLotToSale(sale)) throw new LotError(LOT_ADD_BLOCKED_MESSAGE);
  const { sellerId, ...lotFields } = row;
  const resolved = resolveLotTimingForSale(sale, lotFields.startTime, lotFields.endTime);
  if (!resolved.ok) throw new LotError(resolved.message, 400);
  if (resolved.endTime <= resolved.startTime) {
    throw new LotError("endTime must be after startTime");
  }
  const lockMsg = englishOnlyAdminLotAuctionTypeViolation({
    enabled: deps.englishOnlyAuctions,
    requested: row.auctionType,
  });
  if (lockMsg) throw new LotError(lockMsg);
  const formatMsg = saleModeAuctionTypeViolation(sale.deliveryMode, row.auctionType);
  if (formatMsg) throw new LotError(formatMsg, 422);
  const lotNumber = resolveLotNumberForEmergencyAdd({
    sale,
    requestedLotNumber: lotFields.lotNumber,
    inSaleLots: await findLotsInSale(saleId),
  });
  return {
    sale,
    createdSource: sale.status === "draft" ? "sale_create" : "emergency_add",
    createFields: {
      ...lotFields,
      sellerLegalEntityId: sellerId,
      startTime: resolved.startTime,
      endTime: resolved.endTime,
      saleId,
      ...(lotNumber !== undefined ? { lotNumber } : {}),
    },
  };
}

export async function attachExistingLotToSale(
  deps: SaleServiceDeps,
  userRole: string,
  saleId: string,
  lotId: string,
  userStaffRoles?: StaffRoles | undefined,
  attachVia: LotAttachedToSalePayload["via"] = "attach_endpoint",
): Promise<Result<Lot, LotError | AuthzError>> {
  const role = normalizeUserRoleOrClient(userRole);
  const staff = userStaffRoles;
  if (!canManageCatalogue(role, staff)) {
    return err(
      missingCatalogueCapabilityError(
        "Only staff with auction.manage or catalogue.write can attach lots",
        role,
        staff,
      ),
    );
  }
  try {
    if (deps.transactionRunner && deps.lotLifecycleRecording && deps.repoFactory) {
      // Sale lock first, then the lot (the order sale end takes them in), so two attaches to one
      // sale queue up and each numbers its lot from what the other left.
      return ok(
        await deps.transactionRunner.runInTransaction(async (tx) => {
          const repos = txRepos(deps, tx);
          const sale = await repos.sale.findByIdForUpdate(saleId);
          const lot = await repos.lot.findByIdForUpdate(lotId);
          const placement = await planAttachment(sale, lot, (id) => repos.lot.findBySaleId(id));
          const row = await repos.lot.update(lotId, placement.patch);
          await deps.lotLifecycleRecording?.recordAttached(tx, placement.lot, {
            saleId,
            lotNumber: placement.patch.lotNumber,
            fromSaleId: null,
            via: attachVia,
          });
          return row;
        }),
      );
    }
    const sale = await deps.saleRepo.findById(saleId);
    const lot = await deps.lotRepo.findById(lotId);
    const placement = await planAttachment(sale, lot, (id) => deps.lotRepo.findBySaleId(id));
    const updated = await deps.lotRepo.update(lotId, placement.patch);
    await recordLotLifecycle(deps, async (tx) => {
      await deps.lotLifecycleRecording?.recordAttached(tx, placement.lot, {
        saleId,
        lotNumber: placement.patch.lotNumber,
        fromSaleId: null,
        via: attachVia,
      });
    });
    return ok(updated);
  } catch (e) {
    if (e instanceof LotError) return err(e);
    const mapped = mapSaleAddLotDbError(e);
    if (mapped) return err(mapped);
    throw e;
  }
}

type AttachPlacement = {
  lot: Lot;
  patch: { saleId: string; lotNumber: number; startTime: Date; endTime: Date };
};

/** Checks the sale and lot as they are now and works out the lot's number and timing; throws a `LotError` when it cannot be attached. */
async function planAttachment(
  sale: Sale | null,
  lot: Lot | null,
  findLotsInSale: (saleId: string) => Promise<Lot[]>,
): Promise<AttachPlacement> {
  if (!sale) throw new LotError("Sale not found", 404);
  if (!canAttachLotToSale(sale)) {
    throw new LotError("Lots can only be attached while the sale is draft");
  }
  if (!lot) throw new LotError("Lot not found", 404);
  if (lot.status !== "draft") throw new LotError("Only draft standalone lots can be attached");
  if (lot.saleId != null) throw new LotError("Lot already belongs to a sale");
  const formatMsg = saleModeAuctionTypeViolation(sale.deliveryMode, lot.auctionType);
  if (formatMsg) throw new LotError(formatMsg, 422);
  const resolved = resolveLotTimingForSale(sale, lot.startTime, lot.endTime);
  if (!resolved.ok) throw new LotError(resolved.message, 400);
  const inSale = await findLotsInSale(sale.id);
  const maxNum = inSale.reduce((m, l) => Math.max(m, l.lotNumber ?? 0), 0);
  return {
    lot,
    patch: {
      saleId: sale.id,
      lotNumber: maxNum + 1,
      startTime: resolved.startTime,
      endTime: resolved.endTime,
    },
  };
}

export async function detachLotFromSale(
  deps: SaleServiceDeps,
  userRole: string,
  saleId: string,
  lotId: string,
  userStaffRoles?: StaffRoles | undefined,
): Promise<Result<void, LotError | AuthzError>> {
  const role = normalizeUserRoleOrClient(userRole);
  const staff = userStaffRoles;
  if (!canManageCatalogue(role, staff)) {
    return err(
      missingCatalogueCapabilityError(
        "Only staff with auction.manage or catalogue.write can detach lots",
        role,
        staff,
      ),
    );
  }
  const sale = await deps.saleRepo.findById(saleId);
  if (!sale) return err(new LotError("Sale not found", 404));
  if (!canDetachLotFromSale(sale)) {
    return err(new LotError("Lots can only be detached while the sale is draft"));
  }
  const l = await deps.lotRepo.findById(lotId);
  if (!l || l.saleId !== saleId) {
    return err(new LotError("Lot not found in this sale", 404));
  }
  const lotAtgConflict = await assertLotMovableOnAtg(deps.saleChannelReader, lotId, saleId);
  if (lotAtgConflict) return err(lotAtgConflict);
  if (l.status !== "draft") {
    return err(new LotError("Only draft lots can be moved between sales"));
  }
  const fromSaleId = l.saleId;
  if (deps.transactionRunner && deps.lotLifecycleRecording && deps.repoFactory) {
    try {
      await deps.transactionRunner.runInTransaction(async (tx) => {
        const repos = txRepos(deps, tx);
        // Sale before lot, as publish does: a detach cannot slip in between publish's checks and
        // its writes, and what was validated is checked again under the locks.
        const lockedSale = await repos.sale.findByIdForUpdate(saleId);
        if (!lockedSale) throw new LotError("Sale not found", 404);
        if (!canDetachLotFromSale(lockedSale)) {
          throw new LotError("Lots can only be detached while the sale is draft");
        }
        const lockedLot = await repos.lot.findByIdForUpdate(lotId);
        if (!lockedLot || lockedLot.saleId !== saleId) {
          throw new LotError("Lot not found in this sale", 404);
        }
        if (lockedLot.status !== "draft") {
          throw new LotError("Only draft lots can be moved between sales");
        }
        await repos.lot.clearSaleId(lotId);
        await deps.lotLifecycleRecording?.recordDetached(tx, lockedLot, fromSaleId);
      });
    } catch (e) {
      if (e instanceof LotError) return err(e);
      throw e;
    }
  } else {
    await deps.lotRepo.clearSaleId(lotId);
    await recordLotLifecycle(deps, async (tx) => {
      await deps.lotLifecycleRecording?.recordDetached(tx, l, fromSaleId);
    });
  }
  return ok(undefined);
}
