import type { Database } from "@auction/db";
import type { IAntiShillingGuard, ISaleroomSessionLookup } from "@auction/persistence/interfaces";
import type { DomainEventInput } from "@auction/persistence/lib";
import type { Bid, Lot } from "@auction/types";
import type { LotCloseOutcome } from "./lot-lifecycle-types.js";

export interface ILifecycleDomainEventSink {
  publish(event: DomainEventInput): Promise<void>;
  withTx(tx: Database): ILifecycleDomainEventSink;
}

export type RecordEndedInput = {
  lot: Pick<Lot, "id" | "status" | "saleId" | "sellerLegalEntityId">;
  payload: {
    outcome: "sold" | "no_sale";
    winnerId: string | null;
    saleId: string | null;
    trigger: string;
    hammerPrice?: string | null;
    endedAt?: string;
  };
  actorUserId?: string | null;
};

/** Minimal lot lifecycle event recording for timed transitions in the worker runtime. */
export interface ILotLifecycleTransitionRecorder {
  recordActivated(
    tx: Database,
    lotRow: Pick<Lot, "id" | "status" | "saleId" | "sellerLegalEntityId">,
    activatedAt: Date,
  ): Promise<void>;
  recordEnded(tx: Database, input: RecordEndedInput): Promise<void>;
  recordVoided(
    tx: Database,
    lotRow: Pick<Lot, "id" | "status" | "saleId" | "sellerLegalEntityId">,
    reason: string,
  ): Promise<void>;
}

export interface ILotLifecycleNotifications {
  /** Tells the lot's open pages that it is now active. Best effort: a failure never undoes the opening. */
  notifyLotOpened(a: Lot): Promise<void>;
  notifyWatchlistStarting(a: Lot): Promise<void>;
  notifyEndingSoonBuckets(now: Date): Promise<void>;
  notifyBiddersAfterLotClose(a: Lot, outcome: LotCloseOutcome): Promise<void>;
  stageLotCloseNotificationsInTransaction(input: {
    lot: Lot;
    winnerId: string | null;
    bid: { listForLotSettlement(lotId: string, limit: number): Promise<Bid[]> };
    tx: Database;
  }): Promise<void>;
}

/** Open lots that still hold pre-sale maximums nobody has bid, so the opening replay can be repeated. */
export interface IOpenLotMaximumBacklog {
  listLotIdsAwaitingReplay(limit: number): Promise<string[]>;
}

/**
 * The replay could not reach whatever places the maximums (timeout, gateway or connection
 * failure). Further lots would fail the same way, so the tick stops replaying until the next one.
 */
export class ReplayUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ReplayUnavailableError";
  }
}

/** A step of the lifecycle tick that failed for one lot (or for a whole step when `lotId` is null). */
export type LotLifecycleFault = { step: string; lotId: string | null; error: unknown };
export type LotLifecycleFaultReporter = (fault: LotLifecycleFault) => void;

export type LotLifecycleExecutionPorts = {
  antiShillingGuard?: IAntiShillingGuard | null;
  saleroomSessionLookup?: ISaleroomSessionLookup | null;
  domainEventSink?: ILifecycleDomainEventSink | null;
  lotLifecycleRecording?: ILotLifecycleTransitionRecorder | null;
  notifications: ILotLifecycleNotifications;
  onLotActivated?: ((lotId: string) => Promise<void>) | null;
};

/**
 * Work a clerk outcome caller needs committed atomically with the lot's outcome write. It runs inside
 * the lot transaction, after the lot row is locked and its status written, and only when the outcome
 * actually lands (a lot already closed by someone else never reaches it).
 */
export type ClerkOutcomeOptions = {
  inOutcomeTransaction?: (tx: Database) => Promise<void>;
  /** Trigger written to the lot.ended journal record; defaults to clerk_hammer/timed. */
  recordTrigger?: "onsite_sale_end";
};
