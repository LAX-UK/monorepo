import { lotsAfterSaleZoneChange, reinterpretInZone } from "@auction/datetime";
import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type {
  CreateSaleInput,
  Sale,
  SaleDeliveryMode,
  SaleRescheduledPayload,
  StaffRoles,
  UserRole,
} from "@auction/types";
import { SALE_STAFF_EDIT_FIELDS, isClosedLotStatus } from "@auction/types";
import {
  HERO_VIDEO_URL_REQUIRED,
  SALE_TIME_ZONE_LOCKED_MESSAGE,
  applyHeroPresentationPatch,
  getSaleModeCapabilities,
  isSaleTimeZoneLocked,
  isValidHeroPresentationState,
  saleModeChangeViolation,
} from "@auction/validators";
import type { updateSaleSchema } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import type { z } from "zod";
import { canManageCatalogue } from "../../lib/catalogue-auth.js";
import { type AuthzError, LotError, missingCatalogueCapabilityError } from "../../lib/errors.js";
import { lotTimingViolationForSale } from "../../lib/lot-sale-timing.js";
import { enrichPressCoverageWithOpenGraphImages } from "../../lib/press-coverage-enrichment.js";
import { diffStaffEditFields } from "../../lib/staff-edit-changes.js";
import { isStaleEdit, staleEditError } from "../../lib/stale-edit.js";
import { assertTimeZoneChangeableOnAtg } from "../sale-channel-guards.js";
import { publishSaleEvent, txRepos } from "./sale-mutation-context.js";
import type { SaleServiceDeps } from "./sale-types.js";
import { applyVenueSnapshot } from "./venue-snapshot.js";

export type UpdateSaleBody = z.infer<typeof updateSaleSchema>;

/** Records that staff marked a sale as a test sale, or cleared it, when the flag actually changed. */
async function recordTestFlagChange(
  deps: SaleServiceDeps,
  actorUserId: string | undefined,
  before: Sale,
  after: Sale,
): Promise<void> {
  if (!actorUserId || (before.isTest === true) === (after.isTest === true)) return;
  await publishSaleEvent(deps, actorUserId, after.id, "sale.test_flag_changed", {
    isTest: after.isTest === true,
    status: after.status,
  });
}

type RescheduleEvent = {
  aggregateType: "sale";
  aggregateId: string;
  eventType: "sale.rescheduled";
  payload: SaleRescheduledPayload;
  actorUserId: string;
};

/** The event for a start time that moved, or null when it did not. */
function rescheduleEvent(
  actorUserId: string | undefined,
  before: Sale,
  after: Sale,
): RescheduleEvent | null {
  if (!actorUserId || before.startTime.getTime() === after.startTime.getTime()) return null;
  return {
    aggregateType: "sale",
    aggregateId: after.id,
    eventType: "sale.rescheduled",
    payload: {
      saleId: after.id,
      previousStartAt: before.startTime.toISOString(),
      newStartAt: after.startTime.toISOString(),
    },
    actorUserId,
  };
}

/** The `sale.updated_by_staff` event for an edit, or null when no recorded field changed. */
function staffEditEvent(actorUserId: string | undefined, before: Sale, after: Sale) {
  if (!actorUserId) return null;
  const changes = diffStaffEditFields(before, after, SALE_STAFF_EDIT_FIELDS);
  if (!changes) return null;
  return {
    aggregateType: "sale",
    aggregateId: after.id,
    eventType: "sale.updated_by_staff",
    payload: { changes },
    actorUserId,
  };
}

type SaleModeSwitch = { saleId: string; to: SaleDeliveryMode };

/** Throws a `LotError` when the lots of the sale cannot go into the mode it is being switched to. */
async function assertModeSwitchAllowed(
  modeSwitch: SaleModeSwitch | null,
  lotRepo: ILotRepository,
): Promise<void> {
  if (!modeSwitch) return;
  const lots = await lotRepo.findBySaleId(modeSwitch.saleId);
  // Closed lots cannot be edited any more, so they are not something staff could change.
  const editable = lots.filter((lot) => !isClosedLotStatus(lot.status));
  const violation = saleModeChangeViolation(modeSwitch.to, editable);
  if (violation) throw new LotError(violation, 422);
}

/**
 * Saves a draft sale's edit. A moved start time is recorded as `sale.rescheduled` in the same
 * transaction as the update, so the event exists exactly when the new time does. Without a
 * transaction runner (unit wiring) the event follows the update.
 */
async function saveSaleEdit(
  deps: SaleServiceDeps,
  actorUserId: string | undefined,
  before: Sale,
  patch: Partial<CreateSaleInput>,
  syncDraftLots: ((lotRepo: ILotRepository) => Promise<void>) | undefined,
  modeSwitch: SaleModeSwitch | null,
  expectedUpdatedAt: Date | undefined,
): Promise<Sale> {
  // A write with no token takes no third argument: it is the write every other caller makes.
  const write = (repo: Pick<ISaleRepository, "update">) =>
    expectedUpdatedAt
      ? repo.update(before.id, patch, { expectedUpdatedAt })
      : repo.update(before.id, patch);
  if (deps.transactionRunner && deps.repoFactory) {
    const sink = deps.domainEventSink;
    return deps.transactionRunner.runInTransaction(async (tx) => {
      const repos = txRepos(deps, tx);
      // Sale row lock first, as attach takes it: the lots checked are the ones committed now.
      // The row is locked for every edit, so the diff below is against what is committed now: a
      // change landed between the read and the lock is not attributed to this actor.
      const locked = (await repos.sale.findByIdForUpdate(before.id)) ?? before;
      await assertModeSwitchAllowed(modeSwitch, repos.lot);
      await syncDraftLots?.(repos.lot);
      const updated = await write(repos.sale);
      const event = rescheduleEvent(actorUserId, locked, updated);
      if (event && sink) await sink.withTx(tx).publish(event);
      const edit = staffEditEvent(actorUserId, locked, updated);
      if (edit && sink) await sink.withTx(tx).publish(edit);
      return updated;
    });
  }
  await assertModeSwitchAllowed(modeSwitch, deps.lotRepo);
  await syncDraftLots?.(deps.lotRepo);
  const updated = await write(deps.saleRepo);
  const event = rescheduleEvent(actorUserId, before, updated);
  if (event && deps.domainEventSink) await deps.domainEventSink.publish(event);
  const edit = staffEditEvent(actorUserId, before, updated);
  if (edit && deps.domainEventSink) await deps.domainEventSink.publish(edit);
  return updated;
}

export async function updateDraftSale(
  deps: SaleServiceDeps,
  userRole: string,
  saleId: string,
  body: UpdateSaleBody,
  userStaffRoles?: StaffRoles | undefined,
  actorUserId?: string | undefined,
): Promise<Result<Sale, LotError | AuthzError>> {
  // The form's token is not a sale field: it is split off before the edit is read as one.
  const { expectedUpdatedAt: expectedToken, ...patch } = body;
  const expectedUpdatedAt = expectedToken ? new Date(expectedToken) : undefined;
  const role = userRole as UserRole;
  const staff = userStaffRoles;
  if (!canManageCatalogue(role, staff)) {
    return err(
      missingCatalogueCapabilityError(
        "Only staff with auction.manage or catalogue.write can edit sales",
        role,
        staff,
      ),
    );
  }
  const sale = await deps.saleRepo.findById(saleId);
  if (!sale) return err(new LotError("Sale not found", 404));
  // Refused before any work; the repository's compare-and-set below settles a race after this read.
  if (isStaleEdit(sale.updatedAt, expectedUpdatedAt)) {
    return err(staleEditError("sale", sale.updatedAt));
  }

  if (patch.heroPresentation !== undefined || patch.heroVideoUrl !== undefined) {
    const nextHero = applyHeroPresentationPatch(sale, patch);
    if (!isValidHeroPresentationState(nextHero)) {
      return err(new LotError(HERO_VIDEO_URL_REQUIRED, 422));
    }
  }

  let pressCoverage = patch.pressCoverage;
  if (pressCoverage !== undefined) {
    pressCoverage = await enrichPressCoverageWithOpenGraphImages(sale.pressCoverage, pressCoverage);
  }

  // A test sale is decided before anything is published, bid on or paid for. Once a sale has left
  // draft it may already have been announced, followed or bid on, so the flag is fixed.
  if (
    patch.isTest !== undefined &&
    patch.isTest !== (sale.isTest === true) &&
    sale.status !== "draft"
  ) {
    return err(new LotError("Only a draft sale can be marked as, or cleared of, a test sale", 422));
  }

  // Announced times are quoted in the sale's zone in emails, calendar entries and receipts already
  // sent, so the zone cannot move afterwards, not even after unpublishing back to draft.
  const zoneChanged = patch.timeZone !== undefined && patch.timeZone !== sale.timeZone;
  if (zoneChanged && isSaleTimeZoneLocked(sale)) {
    return err(new LotError(SALE_TIME_ZONE_LOCKED_MESSAGE, 422));
  }
  if (zoneChanged) {
    const atgConflict = await assertTimeZoneChangeableOnAtg(deps.saleChannelReader, sale.id);
    if (atgConflict) return err(atgConflict);
  }

  if (sale.status !== "draft") {
    const publishedPatch: Partial<CreateSaleInput> = {};
    if (patch.coverImages !== undefined) publishedPatch.coverImages = patch.coverImages;
    if (patch.title !== undefined) publishedPatch.title = patch.title;
    if (patch.description !== undefined) publishedPatch.description = patch.description;
    if (patch.heroPresentation !== undefined) {
      publishedPatch.heroPresentation = patch.heroPresentation;
    }
    if (patch.heroVideoUrl !== undefined) {
      publishedPatch.heroVideoUrl = patch.heroVideoUrl ?? null;
    }
    const caps = getSaleModeCapabilities(sale.deliveryMode);
    const canEditStreamUrl =
      caps.allowsStreamUrl &&
      (sale.status === "scheduled" || sale.status === "active") &&
      patch.streamUrl !== undefined;
    if (canEditStreamUrl) {
      publishedPatch.streamUrl = patch.streamUrl ?? null;
    }
    // Press coverage: allowed for all delivery modes and all non-draft statuses.
    if (pressCoverage !== undefined) {
      publishedPatch.pressCoverage = pressCoverage;
    }
    // Auction-day media: only allowed for ended onsite/hybrid sales.
    const dayImagesRequested = patch.dayImages !== undefined;
    if (dayImagesRequested) {
      if (!caps.allowsLocation) {
        return err(
          new LotError("Auction day media is only supported for onsite and hybrid sales", 422),
        );
      }
      if (sale.status !== "ended") {
        return err(
          new LotError("Auction day media can only be saved after the sale has ended", 422),
        );
      }
      publishedPatch.dayImages = patch.dayImages;
    }
    if (Object.keys(publishedPatch).length === 0) {
      return err(new LotError("Only draft sales can be edited"));
    }
    let updated: Sale;
    try {
      updated = expectedUpdatedAt
        ? await deps.saleRepo.update(saleId, publishedPatch, { expectedUpdatedAt })
        : await deps.saleRepo.update(saleId, publishedPatch);
    } catch (e) {
      if (e instanceof LotError) return err(e);
      throw e;
    }
    // No transaction on this path, so the record follows the update.
    const edit = staffEditEvent(actorUserId, sale, updated);
    if (edit) await deps.domainEventSink?.publish(edit);
    if (patch.coverImages !== undefined) {
      await deps.imageCleanup?.enqueueRemovedMany(sale.coverImages, patch.coverImages);
    }
    if (dayImagesRequested && patch.dayImages !== undefined) {
      // Collect all keys (video poster keys too) for cleanup.
      const prevKeys = (sale.dayImages ?? []).flatMap((r) => {
        const keys = [r.key];
        if (r.mediaType === "video" && "posterKey" in r && r.posterKey) keys.push(r.posterKey);
        return keys;
      });
      const nextKeys = patch.dayImages.flatMap((r) => {
        const keys = [r.key];
        if (r.mediaType === "video" && "posterKey" in r && r.posterKey) keys.push(r.posterKey);
        return keys;
      });
      await deps.imageCleanup?.enqueueRemovedMany(prevKeys, nextKeys);
    }
    return ok(updated);
  }
  const zoneChange = zoneChanged ? { from: sale.timeZone, to: patch.timeZone as string } : null;
  // The sale keeps its wall-clock times when its zone changes: a time the caller did not send is
  // read on the old clock and written on the new one.
  const moveSaleTime = (instant: Date): Date =>
    zoneChange ? reinterpretInZone(instant, zoneChange.from, zoneChange.to) : instant;
  const nextStart = patch.startTime ?? moveSaleTime(sale.startTime);
  const nextEnd = patch.endTime ?? moveSaleTime(sale.endTime);
  if (nextEnd <= nextStart) {
    return err(new LotError("endTime must be after startTime"));
  }
  // Saving the zone unchanged is not a zone change, so it never meets the repository's zone guard.
  const { timeZone: _sameZone, ...patchWithoutZone } = patch as Partial<CreateSaleInput>;
  let normalized: Partial<CreateSaleInput> = zoneChanged
    ? { ...(patch as Partial<CreateSaleInput>) }
    : patchWithoutZone;
  if (zoneChanged) {
    if (patch.startTime === undefined) normalized.startTime = nextStart;
    if (patch.endTime === undefined) normalized.endTime = nextEnd;
    if (patch.previewStartTime === undefined && sale.previewStartTime) {
      normalized.previewStartTime = moveSaleTime(sale.previewStartTime);
    }
  }
  if (pressCoverage !== undefined) {
    normalized = { ...normalized, pressCoverage };
  }
  const nextDelivery = patch.deliveryMode ?? sale.deliveryMode;
  const modeSwitch = nextDelivery !== sale.deliveryMode ? { saleId, to: nextDelivery } : null;
  const caps = getSaleModeCapabilities(nextDelivery);
  if (!caps.allowsStreamUrl) {
    normalized.streamUrl = null;
  }
  if (!caps.allowsLocation) {
    normalized.locationName = null;
    normalized.locationAddress = null;
    normalized.locationMapUrl = null;
    normalized.locationAddressLine1 = null;
    normalized.locationAddressLine2 = null;
    normalized.locationCity = null;
    normalized.locationCounty = null;
    normalized.locationPostcode = null;
    normalized.locationCountry = null;
    normalized.venueId = null;
  } else {
    const saleLegalEntityId =
      sale.createdByLegalEntityId ?? (await deps.resolvePlatformCatalogLegalEntityId());
    if (!saleLegalEntityId) {
      return err(new LotError("Sale legal entity is not configured", 400));
    }
    const snapshot = await applyVenueSnapshot(deps.venueRepository, normalized, {
      saleLegalEntityId,
      existingVenueId: sale.venueId ?? null,
      snapshotAddress: false,
    });
    if (snapshot.isErr()) return err(snapshot.error);
    normalized = snapshot.value;
  }
  let syncDraftLots: ((lotRepo: ILotRepository) => Promise<void>) | undefined;
  if (caps.inheritsLotTiming) {
    const lots = await deps.lotRepo.findBySaleId(saleId);
    syncDraftLots = async (lotRepo) => {
      for (const l of lots) {
        if (l.status === "draft") {
          await lotRepo.update(l.id, { startTime: nextStart, endTime: nextEnd });
        }
      }
    };
  } else if (patch.startTime !== undefined || patch.endTime !== undefined || zoneChange) {
    const saleLots = await deps.lotRepo.findBySaleId(saleId);
    // A re-zoned sale's draft lots keep their wall-clock times too, each moved on its own so the
    // stagger between lots survives; other lots are checked as they are.
    const lots = zoneChange
      ? lotsAfterSaleZoneChange(saleLots, zoneChange.from, zoneChange.to)
      : saleLots;
    const nextSale = {
      ...sale,
      deliveryMode: nextDelivery,
      startTime: nextStart,
      endTime: nextEnd,
    };
    const violations: string[] = [];
    for (const l of lots) {
      const violation = lotTimingViolationForSale(nextSale, l.startTime, l.endTime);
      if (violation) {
        violations.push(`${violation} (lot "${l.title}")`);
      }
    }
    if (violations.length > 0) {
      return err(new LotError(violations.join("; "), 400));
    }
    if (zoneChange) {
      syncDraftLots = async (lotRepo) => {
        for (const l of lots) {
          if (l.status === "draft") {
            await lotRepo.update(l.id, { startTime: l.startTime, endTime: l.endTime });
          }
        }
      };
    }
  }
  let updated: Sale;
  try {
    updated = await saveSaleEdit(
      deps,
      actorUserId,
      sale,
      normalized,
      syncDraftLots,
      modeSwitch,
      expectedUpdatedAt,
    );
  } catch (e) {
    if (e instanceof LotError) return err(e);
    throw e;
  }
  await recordTestFlagChange(deps, actorUserId, sale, updated);
  if (patch.coverImages !== undefined) {
    await deps.imageCleanup?.enqueueRemovedMany(sale.coverImages, patch.coverImages);
  }
  if (normalized.dayImages !== undefined) {
    const prevKeys = (sale.dayImages ?? []).flatMap((r) => {
      const keys = [r.key];
      if (r.mediaType === "video" && "posterKey" in r && r.posterKey) keys.push(r.posterKey);
      return keys;
    });
    const nextKeys = normalized.dayImages.flatMap((r) => {
      const keys = [r.key];
      if (r.mediaType === "video" && "posterKey" in r && r.posterKey) keys.push(r.posterKey);
      return keys;
    });
    await deps.imageCleanup?.enqueueRemovedMany(prevKeys, nextKeys);
  }
  return ok(updated);
}
