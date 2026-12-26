import type { Database } from "@auction/db";
import type { ISaleRepository, TransactionRepos } from "@auction/persistence/interfaces";
import type { CreateLotInput, Lot, StaffRoles } from "@auction/types";
import { LOT_STAFF_EDIT_FIELDS, normalizeUserRoleOrClient } from "@auction/types";
import type { UpdateLotMarketingDetailsInput } from "@auction/validators";
import {
  STALE_EDIT_CODE,
  englishOnlyAdminLotAuctionTypeViolation,
  isStartInFutureForPublish,
} from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { canManageCatalogue } from "../../lib/catalogue-auth.js";
import { type AuthzError, LotError, missingCatalogueCapabilityError } from "../../lib/errors.js";
import { diffStaffEditFields } from "../../lib/staff-edit-changes.js";
import { isStaleEdit, staleEditError } from "../../lib/stale-edit.js";
import { assertLotMovableOnAtg } from "../sale-channel-guards.js";
import { type LotPriceFields, assertPricesWithinCeiling } from "./lot-ceiling-guard.js";
import { announceLotCloseChange } from "./lot-close-change.js";
import {
  isLotStatusChanged,
  liveLotBiddingLockedError,
  lotChangedUnderEditError,
  touchesFieldsFrozenOnLiveLot,
} from "./lot-live-edit.js";
import { recordLifecycle } from "./lot-mutation-context.js";
import { mapLotUpdateDbError } from "./lot-number.js";
import { assertLotFormatAllowedOnUpdate } from "./lot-sale-format.js";
import { prepareSaleAssignmentPatch } from "./lot-sale-membership.js";
import { applySaleTimingPolicyToLot } from "./lot-sale-timing.js";
import type { LotServiceDeps } from "./lot-types.js";

/** What a staff form adds to an edit; other writers send neither. */
export type UpdateLotOptions = {
  // Note for the live-lot path: `updatedAt` is not a safe token on an active lot. Bids, anti-snipe
  // extensions and Dutch ticks all bump it, so a guard there would refuse nearly every save. A
  // future live-lot guard needs a content-only token (one those writes do not move).
  /** The lot's `updatedAt` as the form loaded it: the edit lands only while it still is. */
  expectedUpdatedAt?: Date | undefined;
  /** The staff member saving the edit; with it, what changed is recorded as `lot.updated_by_staff`. */
  actorUserId?: string | undefined;
};

/** The `lot.updated_by_staff` event for an edit, or null when no recorded field changed. */
function lotEditEvent(actorUserId: string | undefined, before: Lot, after: Lot) {
  if (!actorUserId) return null;
  const changes = diffStaffEditFields(before, after, LOT_STAFF_EDIT_FIELDS);
  if (!changes) return null;
  return {
    aggregateType: "lot",
    aggregateId: after.id,
    eventType: "lot.updated_by_staff",
    payload: { changes },
    actorUserId,
  };
}

export async function updateLot(
  deps: LotServiceDeps,
  userRole: string,
  lotId: string,
  input: Partial<CreateLotInput>,
  userStaffRoles?: StaffRoles | undefined,
  options?: UpdateLotOptions,
): Promise<Result<Lot, LotError | AuthzError>> {
  const role = normalizeUserRoleOrClient(userRole);
  const staff = userStaffRoles;
  if (!canManageCatalogue(role, staff)) {
    return err(
      missingCatalogueCapabilityError(
        "Only staff with auction.manage or catalogue.write can edit lots",
        role,
        staff,
      ),
    );
  }
  const a = await deps.lotRepo.findById(lotId);
  if (!a) return err(new LotError("Lot not found", 404));
  // A live lot's `updatedAt` moves with every bid, so it is no token there: the edit is not guarded.
  const expectedUpdatedAt = a.status === "active" ? undefined : options?.expectedUpdatedAt;
  // Refused before any work; the repository's compare-and-set below settles a race after this read.
  if (isStaleEdit(a.updatedAt, expectedUpdatedAt)) return err(staleEditError("lot", a.updatedAt));

  if (a.status === "ended" || a.status === "cancelled" || a.status === "voided") {
    return err(new LotError("This lot cannot be edited"));
  }

  if (a.status === "active") {
    return editLiveLot(deps, a, input, "ignoreFrozen");
  }

  const lockMsg = englishOnlyAdminLotAuctionTypeViolation({
    enabled: deps.englishOnlyAuctions,
    existing: a.auctionType,
    ...(input.auctionType !== undefined ? { requested: input.auctionType } : {}),
  });
  if (lockMsg) {
    return err(new LotError(lockMsg));
  }
  const ceilingResult = await assertPricesWithinCeiling(deps, {
    lotId,
    saleId: input.saleId !== undefined ? input.saleId : a.saleId,
    prices: changedPrices(a, input),
  });
  if (ceilingResult.isErr()) return err(ceilingResult.error);
  const patchResult = await prepareSaleAssignmentPatch(deps, lotId, a, input);
  if (patchResult.isErr()) {
    return err(patchResult.error);
  }
  const formatResult = await assertLotFormatAllowedOnUpdate(deps, a, patchResult.value);
  if (formatResult.isErr()) {
    return err(formatResult.error);
  }
  const timingPatchResult = await applySaleTimingPolicyToLot(deps, a, patchResult.value);
  if (timingPatchResult.isErr()) {
    return err(timingPatchResult.error);
  }
  const patch = timingPatchResult.value;
  if (patch.saleId !== undefined && patch.saleId !== a.saleId) {
    const lotAtgConflict = await assertLotMovableOnAtg(deps.saleChannelReader, lotId, a.saleId);
    if (lotAtgConflict) return err(lotAtgConflict);
  }
  const nextStart = patch.startTime ?? a.startTime;
  const nextEnd = patch.endTime ?? a.endTime;
  if (nextEnd <= nextStart) {
    return err(new LotError("endTime must be after startTime"));
  }
  if (
    a.status === "scheduled" &&
    (patch.startTime !== undefined || patch.endTime !== undefined) &&
    !isStartInFutureForPublish(nextStart)
  ) {
    return err(new LotError("startTime must be in the future for scheduled lots"));
  }
  let updated: Lot;
  try {
    updated = await saveValidatedEdit(
      deps,
      a,
      patch,
      input,
      expectedUpdatedAt,
      options?.actorUserId,
    );
  } catch (error) {
    if (isLotStatusChanged(error)) {
      return explainLostEdit(deps, lotId, input);
    }
    if (error instanceof LotError) return err(error);
    const mapped = mapLotUpdateDbError(error);
    if (mapped) {
      return err(mapped);
    }
    throw error;
  }
  if (patch.images !== undefined) {
    await deps.imageCleanup?.enqueueRemovedMany(a.images, patch.images);
  }
  if (a.status === "scheduled" && deps.jobScheduler) {
    const timesChanged =
      nextStart.getTime() !== a.startTime.getTime() || nextEnd.getTime() !== a.endTime.getTime();
    if (timesChanged) {
      await deps.jobScheduler.cancelLotJobs(lotId);
      await deps.jobScheduler.scheduleLot(lotId, nextStart, nextEnd);
    }
  }
  await announceLotCloseChange(deps.lotCloseNotifier, {
    before: a,
    lot: updated,
    closesAt: updated.endTime,
  });
  return ok(updated);
}

/**
 * A live lot keeps its bidding fields; only the allowed ones (images) save. The staff form sends
 * every field, so on a lot that was already live the others are ignored (`ignoreFrozen`). An edit
 * that was started on the lot before it opened is refused outright when it carries any of them.
 */
async function editLiveLot(
  deps: LotServiceDeps,
  live: Lot,
  input: Partial<CreateLotInput>,
  mode: "ignoreFrozen" | "refuseFrozen",
): Promise<Result<Lot, LotError>> {
  const refused = mode === "refuseFrozen" && touchesFieldsFrozenOnLiveLot(input);
  if (refused || input.images === undefined) {
    return err(liveLotBiddingLockedError());
  }
  try {
    const updated = await deps.lotRepo.update(
      live.id,
      { images: input.images },
      // No `expectedUpdatedAt`: bids, extensions and Dutch ticks move it on a live lot.
      { onlyIfStatus: "active" },
    );
    await deps.imageCleanup?.enqueueRemovedMany(live.images, input.images);
    return ok(updated);
  } catch (error) {
    if (isLotStatusChanged(error)) return err(lotChangedUnderEditError());
    throw error;
  }
}

/**
 * Writes an edit that was validated against `before.status`. The write only lands while the lot
 * still has that status: under the lot's row lock when a transaction is available (the lock that
 * bidding and the lifecycle take), and by the guarded UPDATE regardless. Moving the lot between
 * sales takes the sales' row locks first, in id order, then the lot: the order attach, add and
 * publish use, so the lot's number and the sale's draft state are decided under the sale lock.
 */
async function saveValidatedEdit(
  deps: LotServiceDeps,
  before: Lot,
  patch: Partial<CreateLotInput>,
  input: Partial<CreateLotInput>,
  expectedUpdatedAt?: Date | undefined,
  actorUserId?: string | undefined,
): Promise<Lot> {
  const guard = {
    onlyIfStatus: before.status,
    ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
  };
  const saleChanged = patch.saleId !== undefined && patch.saleId !== before.saleId;
  const typeChanged = patch.auctionType !== undefined && patch.auctionType !== before.auctionType;
  const recordSaleChange = async (tx: Database, row: Lot) => {
    if (before.saleId) await deps.lotLifecycleRecording?.recordDetached(tx, before, before.saleId);
    if (patch.saleId) {
      await deps.lotLifecycleRecording?.recordAttached(tx, row, {
        saleId: patch.saleId,
        lotNumber: row.lotNumber,
        fromSaleId: before.saleId,
        via: "patch",
      });
    }
  };
  if (deps.transactionRunner && deps.repoFactory) {
    return deps.transactionRunner.runInTransaction(async (tx) => {
      const repos = deps.repoFactory?.forTransaction(tx);
      if (!repos) throw new Error("lot_service_repo_factory_required");
      if (saleChanged) await lockSalesInIdOrder(repos.sale, [before.saleId, patch.saleId]);
      // A new type is checked against the sale mode as committed now, under the sale lock, so a
      // concurrent switch of the sale to onsite or hybrid cannot slip a Buy now or Dutch lot in.
      if (!saleChanged && typeChanged && before.saleId) {
        await repos.sale.findByIdForUpdate(before.saleId);
        const txDeps: LotServiceDeps = {
          ...deps,
          lotRepo: repos.lot,
          saleRepo: repos.sale,
        };
        const format = await assertLotFormatAllowedOnUpdate(txDeps, before, patch);
        if (format.isErr()) throw format.error;
      }
      const locked = await repos.lot.findByIdForUpdate(before.id);
      if (!locked || locked.status !== before.status) throw lotChangedUnderEditError();
      // The sale locks above came from a read taken before them; if the lot moved meanwhile they
      // are the wrong locks, so the edit is refused rather than applied under them.
      if (saleChanged && locked.saleId !== before.saleId) throw lotChangedUnderEditError();
      const finalPatch = saleChanged
        ? await replanSaleChangeUnderLock(deps, repos, locked, input)
        : patch;
      const row = await repos.lot.update(before.id, finalPatch, guard);
      if (saleChanged) await recordSaleChange(tx, row);
      // Same transaction as the update: the record exists exactly when the edit does. The diff is
      // against the row as locked, so a change committed between the read and the lock is not
      // attributed to this actor.
      const event = lotEditEvent(actorUserId, locked, row);
      if (event && deps.domainEventSink) await deps.domainEventSink.withTx(tx).publish(event);
      return row;
    });
  }
  const row = await deps.lotRepo.update(before.id, patch, guard);
  if (saleChanged) await recordLifecycle(deps, (tx) => recordSaleChange(tx, row));
  // No transaction here (unit wiring): the event follows the update.
  const event = lotEditEvent(actorUserId, before, row);
  if (event && deps.domainEventSink) await deps.domainEventSink.publish(event);
  return row;
}

async function lockSalesInIdOrder(
  saleRepo: Pick<ISaleRepository, "findByIdForUpdate">,
  saleIds: ReadonlyArray<string | null | undefined>,
): Promise<void> {
  const ids = [...new Set(saleIds.filter((id): id is string => id != null))].sort();
  for (const id of ids) await saleRepo.findByIdForUpdate(id);
}

/** Works out the new sale, number and timing again from what is committed now that the locks are held. */
async function replanSaleChangeUnderLock(
  deps: LotServiceDeps,
  repos: TransactionRepos,
  locked: Lot,
  input: Partial<CreateLotInput>,
): Promise<Partial<CreateLotInput>> {
  const txDeps: LotServiceDeps = {
    ...deps,
    lotRepo: repos.lot,
    saleRepo: repos.sale,
  };
  const assigned = await prepareSaleAssignmentPatch(txDeps, locked.id, locked, input);
  if (assigned.isErr()) throw assigned.error;
  const format = await assertLotFormatAllowedOnUpdate(txDeps, locked, assigned.value);
  if (format.isErr()) throw format.error;
  const timed = await applySaleTimingPolicyToLot(txDeps, locked, assigned.value);
  if (timed.isErr()) throw timed.error;
  return timed.value;
}

/**
 * Settles an edit that lost the race with a status change: on a lot that has since opened, the
 * allowed fields still save and anything touching a bidding field is refused with a 409.
 */
async function explainLostEdit(
  deps: LotServiceDeps,
  lotId: string,
  input: Partial<CreateLotInput>,
): Promise<Result<Lot, LotError>> {
  const current = await deps.lotRepo.findById(lotId);
  if (!current) return err(new LotError("Lot not found", 404));
  if (current.status === "active") {
    return editLiveLot(deps, current, input, "refuseFrozen");
  }
  if (current.status === "ended" || current.status === "cancelled" || current.status === "voided") {
    return err(new LotError("This lot cannot be edited"));
  }
  return err(lotChangedUnderEditError());
}

export async function updateLotMarketingDetails(
  deps: LotServiceDeps,
  userRole: string,
  lotId: string,
  patch: UpdateLotMarketingDetailsInput,
  userStaffRoles?: StaffRoles | undefined,
  actorUserId?: string | undefined,
  expectedUpdatedAt?: Date | undefined,
): Promise<Result<Lot, LotError | AuthzError>> {
  const role = normalizeUserRoleOrClient(userRole);
  const staff = userStaffRoles;
  if (!canManageCatalogue(role, staff)) {
    return err(
      missingCatalogueCapabilityError(
        "Only staff with auction.manage or catalogue.write can update marketing details",
        role,
        staff,
      ),
    );
  }
  const a = await deps.lotRepo.findById(lotId);
  if (!a) return err(new LotError("Lot not found", 404));
  // Refused before any work; the repository's compare-and-set below settles a race after this read.
  // Not on a live lot: its `updatedAt` moves with every bid, so it is no token there.
  const expected = a.status === "active" ? undefined : expectedUpdatedAt;
  if (isStaleEdit(a.updatedAt, expected)) return err(staleEditError("lot", a.updatedAt));
  if (a.status === "cancelled" || a.status === "ended") {
    return err(new LotError("Cannot update marketing details for this lot", 400));
  }
  if (patch.estimate !== undefined && !sameEstimate(a.marketingDetails?.estimate, patch.estimate)) {
    const ceilingResult = await assertPricesWithinCeiling(deps, {
      lotId,
      saleId: a.saleId,
      prices: { estimateHigh: patch.estimate?.high },
    });
    if (ceilingResult.isErr()) return err(ceilingResult.error);
  }
  // A write with no token takes no third argument: it is the write every other caller makes.
  let updated: Lot;
  try {
    updated = expected
      ? await deps.lotRepo.updateMarketingDetails(lotId, patch, { expectedUpdatedAt: expected })
      : await deps.lotRepo.updateMarketingDetails(lotId, patch);
  } catch (error) {
    // A write that landed between the check above and this one: the same answer as the check.
    if (error instanceof LotError && error.code === STALE_EDIT_CODE) return err(error);
    throw error;
  }
  if (patch.estimate !== undefined && !sameEstimate(a.marketingDetails?.estimate, patch.estimate)) {
    // A Bid item's Zoho `LAX_Estimate` follows the estimate (systems in sync, PR 5 review).
    await deps.domainEventSink?.publish({
      aggregateType: "lot",
      aggregateId: lotId,
      eventType: "lot.estimate_changed",
      payload: { saleId: updated.saleId ?? null },
    });
    const changes = diffStaffEditFields(
      estimateFields(a.marketingDetails?.estimate),
      estimateFields(updated.marketingDetails?.estimate),
      ["estimateLow", "estimateHigh", "estimateCurrency"],
    );
    if (actorUserId && changes) {
      await deps.domainEventSink?.publish({
        aggregateType: "lot",
        aggregateId: lotId,
        eventType: "lot.updated_by_staff",
        payload: { changes },
        actorUserId,
      });
    }
  }
  return ok(updated);
}

type EstimateLike = { low?: string; high?: string; currency?: string } | null | undefined;

function estimateFields(estimate: EstimateLike) {
  return {
    estimateLow: estimate?.low ?? null,
    estimateHigh: estimate?.high ?? null,
    estimateCurrency: estimate?.currency ?? null,
  };
}

function sameEstimate(a: EstimateLike, b: EstimateLike): boolean {
  if (!a || !b) return !a && !b;
  return a.low === b.low && a.high === b.high && (a.currency ?? null) === (b.currency ?? null);
}

/** The price fields an edit changes, so a lot saved above the ceiling can still be edited elsewhere. */
function changedPrices(before: Lot, input: Partial<CreateLotInput>): LotPriceFields {
  const changed = (next: string | undefined, current: string | null | undefined) =>
    next !== undefined && (next ?? "") !== (current ?? "") ? next : undefined;
  return {
    startingPrice: changed(input.startingPrice, before.startingPrice),
    reservePrice: changed(input.reservePrice, before.reservePrice),
    buyNowPrice: changed(input.buyNowPrice, before.buyNowPrice),
    estimateHigh: changed(
      input.marketingDetails?.estimate?.high,
      before.marketingDetails?.estimate?.high,
    ),
  };
}
