import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { ISaleroomSessionLookup } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import type { ClerkLotOutcomeService } from "./clerk-lot-outcome.service.js";
import type { ILotLifecycleNotifications, ILotLifecycleTransitionRecorder } from "./ports.js";

/** What a lot-end job leaves for its consumer: `deferUntil` when the lot has not reached its end. */
export type EndJobOutcome = { deferUntil?: Date };

/** Scheduled status transitions (scheduled→active, active→ended), Dutch price decrements, and single-lot job hooks. */
export class TimedLotTransitionRunner {
  constructor(
    private readonly repos: IRepositoryFactory,
    private readonly notifications: ILotLifecycleNotifications,
    private readonly clerkOutcomes: ClerkLotOutcomeService,
    private readonly saleroomSessionLookup: ISaleroomSessionLookup | null = null,
    private readonly lotLifecycleRecording: ILotLifecycleTransitionRecorder | null = null,
    /** Optional hook after a lot transitions to `active` (e.g. absentee replay). */
    private readonly onLotActivated: ((lotId: string) => Promise<void>) | null = null,
  ) {}

  private async shouldSkipTimedCloseForLot(lotId: string): Promise<boolean> {
    if (!this.saleroomSessionLookup) return false;
    return this.saleroomSessionLookup.isLotUnderLiveClerkSession(lotId);
  }

  async runDutchDecrements(now: Date = new Date()): Promise<void> {
    const lots = this.repos.root.lot;
    const dutch = await lots.findActiveDutchLots();
    for (const a of dutch) {
      const intervalMs = a.dutchDecrementIntervalMs;
      const lastMs = a.dutchLastDecrementAt?.getTime() ?? a.startTime.getTime();
      if (now.getTime() - lastMs < intervalMs) continue;

      const decDefault = Math.max(0.01, Number(a.startingPrice) * 0.01);
      const dec =
        a.dutchDecrementAmount !== null && a.dutchDecrementAmount !== ""
          ? Number(a.dutchDecrementAmount)
          : decDefault;
      const safeDec = Number.isFinite(dec) && dec > 0 ? dec : decDefault;

      const floor =
        a.reservePrice !== null && a.reservePrice !== "" ? Number(a.reservePrice) : 0.01;
      const safeFloor = Number.isFinite(floor) && floor > 0 ? floor : 0.01;

      const cur = Number(a.currentPrice);
      if (!Number.isFinite(cur)) continue;
      const next = Math.max(safeFloor, cur - safeDec);
      if (next >= cur - 1e-9) continue;

      const expected = a.currentPrice;
      const nextStr = next.toFixed(2);
      await lots.updateDutchCurrentPriceIfMatch(a.id, expected, nextStr, now);
    }
  }

  async runTransitions(now: Date = new Date()): Promise<void> {
    const lots = this.repos.root.lot;
    const toActivate = await lots.findScheduledToActivate(now);
    for (const a of toActivate) {
      await this.activate(a, now);
    }

    await this.runDutchDecrements(now);

    await this.notifications.notifyEndingSoonBuckets(now);

    const toEnd = await lots.findActivePastEnd(now);
    for (const a of toEnd) {
      await this.finalizeLotEnding(a, now);
    }
  }

  /** Idempotent activation for delayed jobs. */
  async processActivateJob(lotId: string, now: Date = new Date()): Promise<void> {
    const a = await this.repos.root.lot.findById(lotId);
    if (!a || a.status !== "scheduled" || a.startTime > now) return;
    await this.activate(a, now);
  }

  /**
   * Makes a scheduled lot active under its row lock, and tells the world only if this call did it:
   * a tick and an activate job racing for the same lot notify once, from whichever won.
   */
  private async activate(a: Lot, now: Date): Promise<void> {
    const activated = await this.repos.runInTransaction(async ({ lot }, tx) => {
      const row = await lot.findByIdForUpdate(a.id);
      if (!row || row.status !== "scheduled" || row.startTime > now) return false;
      await lot.updateStatus(a.id, "active");
      if (a.auctionType === "dutch") {
        await lot.setDutchLastDecrementAt(a.id, now);
      }
      if (this.lotLifecycleRecording) {
        await this.lotLifecycleRecording.recordActivated(tx, row, now);
      }
      return true;
    });
    if (!activated) return;
    await this.notifications.notifyLotOpened(a);
    await this.notifications.notifyWatchlistStarting(a);
    await this.onLotActivated?.(a.id);
  }

  /**
   * Idempotent end for delayed jobs. Extensions made at the same moment share one job id, so the
   * job that fires can be an earlier one than the lot's latest end: the lot's stored end time
   * decides. A lot that does not end yet answers `deferUntil`, and whichever consumer ran the job
   * puts it back to wait for that time.
   */
  async processEndJob(lotId: string, now: Date = new Date()): Promise<EndJobOutcome> {
    const lots = this.repos.root.lot;
    const a = await lots.findById(lotId);
    if (!a || a.status !== "active") return {};
    if (a.endTime > now) return { deferUntil: a.endTime };
    if (await this.shouldSkipTimedCloseForLot(lotId)) return {};
    await this.finalizeLotEnding(a, now);
    return {};
  }

  private async finalizeLotEnding(a: Lot, now: Date): Promise<void> {
    if (await this.shouldSkipTimedCloseForLot(a.id)) return;
    await this.clerkOutcomes.finalizeTimedLotEnding(a, now);
  }
}
