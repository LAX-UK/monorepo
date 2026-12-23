import type { Lot, Sale, StaffRoles, UserRole } from "@auction/types";
import { roleHasCapability } from "@auction/types";
import { type Result, err, ok } from "neverthrow";
import { AuthzError, LotError } from "../../lib/errors.js";
import {
  rollbackSalePublishOnScheduleFailure,
  scheduleJobsFailedError,
} from "../../lib/lot-schedule-jobs.js";
import type { ISalePublishService, SalePublishOptions } from "../interfaces/sale-publish.js";
import { assertCanCancelSaleOnAtg } from "../sale-channel-guards.js";
import {
  publishSaleEvent,
  recordLotLifecycle,
  scheduleRollbackDeps,
  txRepos,
} from "./sale-mutation-context.js";
import {
  applyVenueSnapshotForPublish,
  assertCanPublishSale,
  lotScheduleWindowForPublish,
  scheduleSaleLotsForPublish,
  validatePublishReadiness,
} from "./sale-publish.pipeline.js";
import { SALE_CANCELLABLE } from "./sale-status-policy.js";
import type { SaleServiceDeps } from "./sale-types.js";

const UNPUBLISH_NOT_SCHEDULED_MESSAGE =
  "Only scheduled sales can be reverted to draft (no active or ended sales)";
export const UNPUBLISH_LOT_OPENED_MESSAGE =
  "A lot has already opened — this sale can no longer be unpublished";

export class SalePublishService implements ISalePublishService {
  constructor(private readonly deps: SaleServiceDeps) {}

  async publish(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
    options: SalePublishOptions = {},
  ): Promise<Result<{ sale: Sale; lots: Lot[] }, LotError | AuthzError>> {
    const authz = await assertCanPublishSale(userRole, userStaffRoles);
    if (authz.isErr()) return err(authz.error);

    const readiness = await validatePublishReadiness(this.deps, saleId);
    if (readiness.isErr()) return err(readiness.error);

    const withVenue = await applyVenueSnapshotForPublish(this.deps, saleId, readiness.value);
    if (withVenue.isErr()) return err(withVenue.error);

    const { lots } = withVenue.value;
    const scheduled = await scheduleSaleLotsForPublish(this.deps, saleId, userId, withVenue.value);
    if (scheduled.isErr()) return err(scheduled.error);

    const scheduledLotIds: string[] = [];
    for (const l of lots) {
      const { lotStart, lotEnd } = lotScheduleWindowForPublish(withVenue.value, l);
      try {
        await this.deps.jobScheduler?.scheduleLot(l.id, lotStart, lotEnd);
        scheduledLotIds.push(l.id);
      } catch {
        await rollbackSalePublishOnScheduleFailure({
          ...scheduleRollbackDeps(this.deps),
          saleRepo: this.deps.saleRepo,
          saleId,
          lots,
          scheduledLotIds,
          actorUserId: userId,
        });
        return err(scheduleJobsFailedError());
      }
    }
    const updatedSale = await this.deps.saleRepo.findById(saleId);
    if (!updatedSale) return err(new LotError("Sale not found", 404));
    const updatedLots = await this.deps.lotRepo.findBySaleId(saleId);
    await publishSaleEvent(this.deps, userId, saleId, "sale.published", {
      from_status: "draft",
      to_status: "scheduled",
      lotCount: updatedLots.length,
      deliveryMode: updatedSale.deliveryMode,
      // Read by the sale alert matcher: unticked marks the sale announced without telling anyone.
      announce: options.announce !== false,
    });
    return ok({ sale: updatedSale, lots: updatedLots });
  }

  /** Revert a scheduled sale (and its scheduled lots) back to draft. */
  async unpublish(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>> {
    if (!roleHasCapability(userRole as UserRole, "auction.manage", userStaffRoles)) {
      return err(new AuthzError("Only staff with auction.manage can unpublish sales", 403));
    }
    const sale = await this.deps.saleRepo.findById(saleId);
    if (!sale) return err(new LotError("Sale not found", 404));
    if (sale.status !== "scheduled") {
      return err(new LotError(UNPUBLISH_NOT_SCHEDULED_MESSAGE, 409));
    }
    let unpublished: Lot[];
    try {
      unpublished = await this.revertSaleToDraft(userId, saleId);
    } catch (error) {
      if (error instanceof LotError) return err(error);
      throw error;
    }
    // Jobs are cancelled once the change has committed; a job that still fires finds a draft lot.
    for (const l of unpublished) {
      await this.deps.jobScheduler?.cancelLotJobs(l.id);
    }
    const updated = await this.deps.saleRepo.findById(saleId);
    if (!updated) return err(new LotError("Sale not found", 404));
    await publishSaleEvent(this.deps, userId, saleId, "sale.unpublished", {
      from_status: "scheduled",
      to_status: "draft",
    });
    return ok(updated);
  }

  /**
   * Puts the sale and its scheduled lots back to draft in one transaction. The sale row is locked
   * first and then each lot; if any lot has opened or closed meanwhile the whole change is refused
   * and nothing is written.
   */
  private async revertSaleToDraft(userId: string, saleId: string): Promise<Lot[]> {
    const { transactionRunner, lotLifecycleRecording, repoFactory } = this.deps;
    if (!transactionRunner || !lotLifecycleRecording || !repoFactory) {
      return this.revertSaleToDraftWithoutTransaction(userId, saleId);
    }
    return transactionRunner.runInTransaction(async (tx) => {
      const repos = txRepos(this.deps, tx);
      const sale = await repos.sale.findByIdForUpdate(saleId);
      if (!sale) throw new LotError("Sale not found", 404);
      if (sale.status !== "scheduled") throw new LotError(UNPUBLISH_NOT_SCHEDULED_MESSAGE, 409);
      const lots: Lot[] = [];
      for (const l of await repos.lot.findBySaleId(saleId)) {
        const locked = await repos.lot.findByIdForUpdate(l.id);
        if (!locked) continue;
        if (locked.status !== "scheduled" && locked.status !== "draft") {
          throw new LotError(UNPUBLISH_LOT_OPENED_MESSAGE, 409, "lot_already_opened");
        }
        lots.push(locked);
      }
      const scheduled = lots.filter((l) => l.status === "scheduled");
      for (const l of scheduled) {
        await repos.lot.updateStatus(l.id, "draft");
        await lotLifecycleRecording.recordUnpublished(
          tx,
          { ...l, status: "draft" },
          "sale_unpublish",
          userId,
        );
      }
      await repos.sale.updateStatus(saleId, "draft");
      return scheduled;
    });
  }

  private async revertSaleToDraftWithoutTransaction(
    userId: string,
    saleId: string,
  ): Promise<Lot[]> {
    const lots = await this.deps.lotRepo.findBySaleId(saleId);
    if (lots.some((l) => l.status !== "scheduled" && l.status !== "draft")) {
      throw new LotError(UNPUBLISH_LOT_OPENED_MESSAGE, 409, "lot_already_opened");
    }
    const scheduled = lots.filter((l) => l.status === "scheduled");
    for (const l of scheduled) {
      await this.deps.lotRepo.updateStatus(l.id, "draft");
      await recordLotLifecycle(this.deps, async (tx) => {
        await this.deps.lotLifecycleRecording?.recordUnpublished(
          tx,
          { ...l, status: "draft" },
          "sale_unpublish",
          userId,
        );
      });
    }
    await this.deps.saleRepo.updateStatus(saleId, "draft");
    return scheduled;
  }

  async cancel(
    userId: string,
    userRole: string,
    saleId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<Sale, LotError | AuthzError>> {
    if (!roleHasCapability(userRole as UserRole, "auction.manage", userStaffRoles)) {
      return err(new AuthzError("Only staff with auction.manage can cancel sales", 403));
    }
    const sale = await this.deps.saleRepo.findById(saleId);
    if (!sale) return err(new LotError("Sale not found", 404));
    if (!SALE_CANCELLABLE.has(sale.status)) {
      return err(new LotError("This sale cannot be cancelled"));
    }
    const atgConflict = await assertCanCancelSaleOnAtg(this.deps.saleChannelReader, saleId);
    if (atgConflict) return err(atgConflict);
    const lots = await this.deps.lotRepo.findBySaleId(saleId);
    const cancelledLots = lots.filter(
      (l) => l.status === "draft" || l.status === "scheduled" || l.status === "active",
    );
    for (const l of cancelledLots) {
      await this.deps.jobScheduler?.cancelLotJobs(l.id);
    }
    if (this.deps.transactionRunner && this.deps.lotLifecycleRecording) {
      await this.deps.transactionRunner.runInTransaction(async (tx) => {
        const lotRepo = txRepos(this.deps, tx).lot;
        const saleRepo = txRepos(this.deps, tx).sale;
        for (const l of lots) {
          if (l.status === "draft" || l.status === "scheduled" || l.status === "active") {
            await lotRepo.updateStatus(l.id, "cancelled");
            const row = await lotRepo.findById(l.id);
            if (!row) throw new LotError("Lot not found", 404);
            await this.deps.lotLifecycleRecording?.recordCancelled(tx, row, "sale_cancel", userId);
          }
        }
        await saleRepo.updateStatus(saleId, "cancelled");
      });
    } else {
      for (const l of lots) {
        if (l.status === "draft" || l.status === "scheduled" || l.status === "active") {
          await this.deps.lotRepo.updateStatus(l.id, "cancelled");
          await recordLotLifecycle(this.deps, async (tx) => {
            await this.deps.lotLifecycleRecording?.recordCancelled(
              tx,
              { ...l, status: "cancelled" },
              "sale_cancel",
              userId,
            );
          });
        }
      }
      await this.deps.saleRepo.updateStatus(saleId, "cancelled");
    }
    // A cancelled lot leaves telephone bookings, as it does when it is cancelled on its own.
    for (const l of cancelledLots) {
      await this.deps.telephoneBookings?.removeLotFromActiveBookings(saleId, l.id);
    }
    const updated = await this.deps.saleRepo.findById(saleId);
    if (!updated) return err(new LotError("Sale not found", 404));
    await publishSaleEvent(this.deps, userId, saleId, "sale.cancelled", {
      from_status: sale.status,
      to_status: "cancelled",
      lotCount: lots.length,
      cancelledLotIds: cancelledLots.map((l) => l.id),
    });
    return ok(updated);
  }
}
