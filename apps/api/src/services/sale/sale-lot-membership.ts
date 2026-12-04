import {
  LOT_ADD_BLOCKED_MESSAGE,
  canAddLotToSale,
  canAttachLotToSale,
  canDetachLotFromSale,
} from "@auction/domain";
import type { Lot, Sale, StaffRoles } from "@auction/types";
import { normalizeUserRoleOrClient } from "@auction/types";
import type { CreateNestedLotForSaleInput } from "@auction/validators";
import { englishOnlyAdminLotAuctionTypeViolation } from "@auction/validators";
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
  const sale = await deps.saleRepo.findById(saleId);
  if (!sale) return err(new LotError("Sale not found", 404));
  if (!canAddLotToSale(sale)) {
    return err(new LotError(LOT_ADD_BLOCKED_MESSAGE));
  }
  const { sellerId, ...lotFields } = row;
  const resolved = resolveLotTimingForSale(sale, lotFields.startTime, lotFields.endTime);
  if (!resolved.ok) {
    return err(new LotError(resolved.message, 400));
  }
  if (resolved.endTime <= resolved.startTime) {
    return err(new LotError("endTime must be after startTime"));
  }
  const lockMsg = englishOnlyAdminLotAuctionTypeViolation({
    enabled: deps.englishOnlyAuctions,
    requested: row.auctionType,
  });
  if (lockMsg) {
    return err(new LotError(lockMsg));
  }
  const inSaleLots = await deps.lotRepo.findBySaleId(saleId);
  const lotNumber = resolveLotNumberForEmergencyAdd({
    sale,
    requestedLotNumber: lotFields.lotNumber,
    inSaleLots,
  });
  const createdSource =
    sale.status === "draft" ? ("sale_create" as const) : ("emergency_add" as const);
  const createFields = {
    ...lotFields,
    sellerLegalEntityId: sellerId,
    startTime: resolved.startTime,
    endTime: resolved.endTime,
    saleId,
    ...(lotNumber !== undefined ? { lotNumber } : {}),
  };
  let created: Lot;
  if (deps.transactionRunner && deps.lotLifecycleRecording) {
    try {
      created = await deps.transactionRunner.runInTransaction(async (tx) => {
        const lotRepo = txRepos(deps, tx).lot;
        const row = await lotRepo.create(createFields);
        await deps.lotLifecycleRecording?.recordCreated(tx, { lot: row, source: createdSource });
        return row;
      });
    } catch (e) {
      const mapped = mapSaleAddLotDbError(e);
      if (mapped) return err(mapped);
      throw e;
    }
  } else {
    try {
      created = await deps.lotRepo.create(createFields);
    } catch (e) {
      const mapped = mapSaleAddLotDbError(e);
      if (mapped) return err(mapped);
      throw e;
    }
    await recordLotLifecycle(deps, async (tx) => {
      await deps.lotLifecycleRecording?.recordCreated(tx, {
        lot: created,
        source: createdSource,
      });
    });
  }
  if (sale.status !== "draft") {
    const published = await publishSingleLot({ lot: created, sale }, publishSingleLotDeps(deps));
    if (published.isErr()) {
      await rollbackFailedEmergencyLotAdd(created, publishSingleLotDeps(deps));
      return err(emergencyAddPublishFailedError(published.error, created.id, true));
    }
    return ok(published.value);
  }
  return ok(created);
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
  if (deps.transactionRunner && deps.lotLifecycleRecording) {
    await deps.transactionRunner.runInTransaction(async (tx) => {
      const lotRepo = txRepos(deps, tx).lot;
      await lotRepo.clearSaleId(lotId);
      await deps.lotLifecycleRecording?.recordDetached(tx, l, fromSaleId);
    });
  } else {
    await deps.lotRepo.clearSaleId(lotId);
    await recordLotLifecycle(deps, async (tx) => {
      await deps.lotLifecycleRecording?.recordDetached(tx, l, fromSaleId);
    });
  }
  return ok(undefined);
}
