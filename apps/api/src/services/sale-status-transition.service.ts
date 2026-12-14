import type { Database } from "@auction/db";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { Lot, LotStatus, Sale, StaffRoles, UserRole } from "@auction/types";
import { isClosedLotStatus, roleHasCapability } from "@auction/types";
import { saleModeEndsManually } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { AuthzError, LotError } from "../lib/errors.js";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { ILotJobScheduler } from "./interfaces/job-scheduler.js";
import type { ILotLifecycleRecorder } from "./interfaces/lot-lifecycle-recorder.js";
import type { ILotStatusAdminService } from "./interfaces/lot-status-admin.js";
import type { ISaleLotSettlement } from "./interfaces/sale-lot-settlement.js";
import type { ISaleStatusTransitionService } from "./interfaces/sale-status-transition.js";
import { LotStatusAdminService } from "./lot-status-admin.service.js";

const MAX_END_ATTEMPTS = 5;

/** Rolls back the sale-end transaction when a lot went on the block after the open lots were last closed. */
class SaleEndLotStillOpen extends Error {}

export class SaleStatusTransitionService implements ISaleStatusTransitionService {
  private readonly lotStatusAdmin: ILotStatusAdminService;

  constructor(
    private readonly saleRepo: ISaleRepository,
    private readonly lotRepo: ILotRepository,
    private readonly jobScheduler: ILotJobScheduler | null,
    private readonly transactionRunner: ITransactionRunner | null = null,
    private readonly domainEventSink: IDomainEventSink | null = null,
    private readonly lotLifecycleRecording: ILotLifecycleRecorder | null = null,
    legalEntityRepository: ILegalEntityRepository | null = null,
    enforceIndividualConnectOnPublish = false,
    private readonly repoFactory: IRepositoryFactory | null = null,
    lotStatusAdmin?: ILotStatusAdminService,
    private readonly lotSettlement: ISaleLotSettlement | null = null,
  ) {
    this.lotStatusAdmin =
      lotStatusAdmin ??
      new LotStatusAdminService(
        saleRepo,
        lotRepo,
        jobScheduler,
        transactionRunner,
        lotLifecycleRecording,
        legalEntityRepository,
        enforceIndividualConnectOnPublish,
        repoFactory,
      );
  }

  private txRepos(tx: Database) {
    if (!this.repoFactory) {
      throw new Error("sale_status_transition_repo_factory_required");
    }
    return this.repoFactory.forTransaction(tx);
  }

  private async recordLot(fn: (tx: Database) => Promise<void>): Promise<void> {
    if (!this.transactionRunner || !this.lotLifecycleRecording) return;
    await this.transactionRunner.runInTransaction(fn);
  }

  async markOnsiteSaleEnded(
    userRole: string,
    saleId: string,
    reason?: string,
    userStaffRoles?: StaffRoles | undefined,
    actorUserId?: string | null,
  ): Promise<Result<{ sale: Sale; lots: Lot[] }, LotError | AuthzError>> {
    if (!roleHasCapability(userRole as UserRole, "auction.manage", userStaffRoles)) {
      return err(new AuthzError("Only staff with auction.manage can change sale status", 403));
    }
    const sale = await this.saleRepo.findById(saleId);
    if (!sale) return err(new LotError("Sale not found", 404));
    if (!saleModeEndsManually(sale.deliveryMode)) {
      return err(
        new LotError(
          "Only saleroom sales can be ended manually; online sales end when their lots close",
        ),
      );
    }
    if (sale.status !== "active" && sale.status !== "scheduled") {
      return err(new LotError("Only active or scheduled sales can be marked ended"));
    }

    const openLots = (await this.lotRepo.findBySaleId(saleId)).filter(
      (l) => l.status === "scheduled" || l.status === "active",
    );
    if (openLots.some((l) => l.status === "active") && !this.lotSettlement) {
      throw new Error("sale_status_transition_lot_settlement_required");
    }
    for (const l of openLots) {
      await this.jobScheduler?.cancelLotJobs(l.id);
    }

    if (this.transactionRunner && this.lotLifecycleRecording) {
      // Only the clerk's hammer sells a lot in the room, so every lot still open when the sale
      // ends closes as no sale, whatever bids it holds (no winner, no invoice; notices staged).
      // Lots being bid on close through the lot settlement under their row lock. Lots that never
      // opened are closed as no sale in the same transaction that ends the sale. A lot that goes
      // on the block in between is seen as active under that lock: the transaction rolls back
      // and it is closed on the next attempt.
      for (let attempt = 0; attempt < MAX_END_ATTEMPTS; attempt++) {
        if (!this.lotSettlement) throw new Error("sale_status_transition_lot_settlement_required");
        await this.lotSettlement.closeActiveLotsUnsold(saleId, {
          recordTrigger: "onsite_sale_end",
        });
        try {
          await this.transactionRunner.runInTransaction(async (tx) => {
            const { lot: lotRepo, sale: saleRepo } = this.txRepos(tx);
            // Takes the sale row lock: a concurrent end waits here, then finds the sale ended.
            const moved = await saleRepo.transitionStatus(saleId, ["active", "scheduled"], "ended");
            if (!moved) return;
            for (const l of await this.lotRepo.findBySaleId(saleId)) {
              if (isClosedLotStatus(l.status)) continue;
              const row = await lotRepo.findByIdForUpdate(l.id);
              if (!row || isClosedLotStatus(row.status)) continue;
              // A draft lot never went on the block (e.g. its jobs failed to schedule); it has
              // nothing to close and is left as it is, as in the non-transactional path.
              if (row.status === "draft") continue;
              if (row.status !== "scheduled") throw new SaleEndLotStillOpen();
              await lotRepo.updateStatus(row.id, "ended");
              await this.lotLifecycleRecording?.recordEnded(tx, {
                lot: { ...row, status: "ended" },
                payload: {
                  outcome: "no_sale",
                  winnerId: null,
                  saleId: row.saleId,
                  trigger: "onsite_sale_end",
                },
                actorUserId: actorUserId ?? null,
              });
            }
            if (this.domainEventSink) {
              await this.domainEventSink.withTx(tx).publish({
                aggregateType: "sale",
                aggregateId: saleId,
                eventType: "sale.ended",
                payload: {
                  from_status: sale.status,
                  to_status: "ended",
                  ...(reason ? { reason } : {}),
                },
                actorUserId: actorUserId ?? null,
              });
            }
          });
          break;
        } catch (e) {
          if (e instanceof SaleEndLotStillOpen && attempt < MAX_END_ATTEMPTS - 1) continue;
          if (e instanceof SaleEndLotStillOpen) {
            return err(
              new LotError("A lot is still being put on the block; try ending again", 409),
            );
          }
          throw e;
        }
      }
    } else {
      if (openLots.some((l) => l.status === "active")) {
        await this.lotSettlement?.closeActiveLotsUnsold(saleId, {
          recordTrigger: "onsite_sale_end",
        });
      }
      const endingLots = (await this.lotRepo.findBySaleId(saleId)).filter(
        (l) => l.status === "scheduled",
      );
      for (const l of endingLots) {
        await this.lotRepo.updateStatus(l.id, "ended");
        await this.recordLot(async (tx) => {
          await this.lotLifecycleRecording?.recordEnded(tx, {
            lot: { ...l, status: "ended" },
            payload: {
              outcome: "no_sale",
              winnerId: null,
              saleId: l.saleId,
              trigger: "onsite_sale_end",
            },
            actorUserId: actorUserId ?? null,
          });
        });
      }
      const moved = await this.saleRepo.transitionStatus(saleId, ["active", "scheduled"], "ended");
      if (moved && this.domainEventSink) {
        await this.domainEventSink.publish({
          aggregateType: "sale",
          aggregateId: saleId,
          eventType: "sale.ended",
          payload: {
            from_status: sale.status,
            to_status: "ended",
            ...(reason ? { reason } : {}),
          },
          actorUserId: actorUserId ?? null,
        });
      }
    }

    const updatedSale = await this.saleRepo.findById(saleId);
    if (!updatedSale) return err(new LotError("Sale not found", 404));
    const updatedLots = await this.lotRepo.findBySaleId(saleId);
    return ok({ sale: updatedSale, lots: updatedLots });
  }

  setLotStatus(
    userRole: string,
    saleId: string,
    lotId: string,
    status: LotStatus,
    reason?: string,
    userStaffRoles?: StaffRoles | undefined,
  ) {
    return this.lotStatusAdmin.setLotStatus(
      userRole,
      saleId,
      lotId,
      status,
      reason,
      userStaffRoles,
    );
  }
}
