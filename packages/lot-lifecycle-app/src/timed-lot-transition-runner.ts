import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { ISaleroomSessionLookup } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import type { ClerkLotOutcomeService } from "./clerk-lot-outcome.service.js";
import {
  type ILotLifecycleNotifications,
  type ILotLifecycleTransitionRecorder,
  type IOpenLotMaximumBacklog,
  type LotLifecycleFaultReporter,
  ReplayUnavailableError,
} from "./ports.js";

/** What a lot-end job leaves for its consumer: `deferUntil` when the lot has not reached its end. */
export type EndJobOutcome = { deferUntil?: Date };

/** How many open lots one tick re-offers their unplaced maximums to. */
const MAXIMUM_REPLAY_BATCH = 25;

const reportToConsole: LotLifecycleFaultReporter = ({ step, lotId, error }) =>
  console.error(`[TimedLotTransitionRunner] ${step} failed`, { lotId, error });

export type TimedRunnerOptions = {
  /** Where open lots with unplaced maximums are found, so a replay that did not finish is repeated. */
  maximumBacklog?: IOpenLotMaximumBacklog | null;
  /** Where a failed step is reported; defaults to the console. */
  reportFault?: LotLifecycleFaultReporter;
};

/** Shared by the replays of one tick: once the replay is unreachable, the rest of the tick skips it. */
type ReplayCircuit = { open: boolean };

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
    private readonly options: TimedRunnerOptions = {},
  ) {}

  /** Runs one step; a failure is reported and never stops the steps or lots behind it. */
  private async isolated(step: string, lotId: string | null, work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      (this.options.reportFault ?? reportToConsole)({ step, lotId, error });
    }
  }

  private async eachLot(step: string, lots: readonly Lot[], work: (a: Lot) => Promise<void>) {
    for (const a of lots) {
      await this.isolated(step, a.id, () => work(a));
    }
  }

  /** Room sales close only at the clerk's word, never by the clock; online sales close on time. */
  private async shouldSkipTimedCloseForLot(lotId: string): Promise<boolean> {
    if (!this.saleroomSessionLookup) return false;
    return this.saleroomSessionLookup.isLotClosedByRoomOnly(lotId);
  }

  async runDutchDecrements(now: Date = new Date()): Promise<void> {
    const lots = this.repos.root.lot;
    const dutch = await lots.findActiveDutchLots();
    await this.eachLot("dutch_decrement", dutch, (a) => this.decrementDutchLot(a, now));
  }

  private async decrementDutchLot(a: Lot, now: Date): Promise<void> {
    const intervalMs = a.dutchDecrementIntervalMs;
    const lastMs = a.dutchLastDecrementAt?.getTime() ?? a.startTime.getTime();
    if (now.getTime() - lastMs < intervalMs) return;

    const decDefault = Math.max(0.01, Number(a.startingPrice) * 0.01);
    const dec =
      a.dutchDecrementAmount !== null && a.dutchDecrementAmount !== ""
        ? Number(a.dutchDecrementAmount)
        : decDefault;
    const safeDec = Number.isFinite(dec) && dec > 0 ? dec : decDefault;

    const floor = a.reservePrice !== null && a.reservePrice !== "" ? Number(a.reservePrice) : 0.01;
    const safeFloor = Number.isFinite(floor) && floor > 0 ? floor : 0.01;

    const cur = Number(a.currentPrice);
    if (!Number.isFinite(cur)) return;
    const next = Math.max(safeFloor, cur - safeDec);
    if (next >= cur - 1e-9) return;

    await this.repos.root.lot.updateDutchCurrentPriceIfMatch(
      a.id,
      a.currentPrice,
      next.toFixed(2),
      now,
    );
  }

  /**
   * Every step runs even when an earlier one failed, and one lot's failure never skips the lots
   * behind it: closes are the backstop for lost end jobs, so they always get their turn.
   */
  async runTransitions(now: Date = new Date()): Promise<void> {
    const lots = this.repos.root.lot;
    const circuit: ReplayCircuit = { open: false };
    await this.isolated("activate_scan", null, async () => {
      const toActivate = await lots.findScheduledToActivate(now);
      await this.eachLot("activate", toActivate, (a) => this.activate(a, now, circuit));
    });
    await this.isolated("dutch_scan", null, () => this.runDutchDecrements(now));
    await this.isolated("ending_soon", null, () => this.notifications.notifyEndingSoonBuckets(now));
    await this.isolated("close_scan", null, async () => {
      const toEnd = await lots.findActivePastEnd(now);
      await this.eachLot("close", toEnd, (a) => this.finalizeLotEnding(a, now));
    });
    // Last, so a slow or unreachable replay can never delay a close.
    await this.isolated("replay_scan", null, () => this.replayUnplacedMaximums(circuit));
  }

  /**
   * Opening replay is idempotent per maximum, so it is offered again to every open lot that
   * still holds one nobody bid. This recovers a replay lost to a restart, a failed request or a
   * notice that threw, without any state of its own.
   */
  private async replayUnplacedMaximums(circuit: ReplayCircuit): Promise<void> {
    const { maximumBacklog } = this.options;
    if (!maximumBacklog || circuit.open) return;
    const lotIds = await maximumBacklog.listLotIdsAwaitingReplay(MAXIMUM_REPLAY_BATCH);
    for (const lotId of lotIds) {
      if (circuit.open) return;
      await this.isolated("replay_maximums", lotId, () => this.replayMaximums(lotId, circuit));
    }
  }

  private async replayMaximums(lotId: string, circuit: ReplayCircuit): Promise<void> {
    if (circuit.open) return;
    try {
      await this.onLotActivated?.(lotId);
    } catch (error) {
      if (error instanceof ReplayUnavailableError) circuit.open = true;
      throw error;
    }
  }

  /** Idempotent activation for delayed jobs. */
  async processActivateJob(lotId: string, now: Date = new Date()): Promise<void> {
    const a = await this.repos.root.lot.findById(lotId);
    if (!a || a.status !== "scheduled" || a.startTime > now) return;
    await this.activate(a, now, { open: false });
  }

  /**
   * Makes a scheduled lot active under its row lock, and tells the world only if this call did it:
   * a tick and an activate job racing for the same lot notify once, from whichever won.
   */
  private async activate(a: Lot, now: Date, circuit: ReplayCircuit): Promise<void> {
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
    // The lot is open for good. Maximums are placed first and every notice is best effort, so
    // neither can stop the other; a replay that fails here is repeated by a later tick.
    await this.isolated("replay_maximums", a.id, () => this.replayMaximums(a.id, circuit));
    await this.isolated("notify_lot_opened", a.id, () => this.notifications.notifyLotOpened(a));
    await this.isolated("notify_watchlist_starting", a.id, () =>
      this.notifications.notifyWatchlistStarting(a),
    );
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
    // The room closes these lots, so the job is consumed whatever the end time says: an
    // anti-snipe extension must not keep a job queued that can never close the lot.
    if (await this.shouldSkipTimedCloseForLot(lotId)) return {};
    if (a.endTime > now) return { deferUntil: a.endTime };
    await this.finalizeLotEnding(a, now);
    return {};
  }

  private async finalizeLotEnding(a: Lot, now: Date): Promise<void> {
    if (await this.shouldSkipTimedCloseForLot(a.id)) return;
    await this.clerkOutcomes.finalizeTimedLotEnding(a, now);
  }
}
