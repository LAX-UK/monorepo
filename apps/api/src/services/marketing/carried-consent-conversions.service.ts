import type { Database } from "@auction/db";
import { isMarketingConsentGranted } from "@auction/marketing-events";
import type {
  IMarketingConsentRecordRepository,
  MarketingConsentAction,
  MarketingConsentRecord,
} from "@auction/persistence/interfaces";
import type { ClickIds, MarketingEvent, MarketingEventBase } from "@auction/types";
import type { AppLogger } from "../../lib/logger.js";
import {
  type MarketingCarriedConversionOutcome,
  recordMarketingCarriedConversionOutcome,
} from "../../lib/marketing-carried-conversion-metrics.js";
import { nowUnixSeconds } from "../../lib/marketing-event-factory.js";
import type { IMarketingEventService } from "../interfaces/marketing-event-service.js";
import type { AfterCommit, IServerConversions } from "../interfaces/server-conversions.js";
import type { MarketingConsentCarryMode } from "./marketing-consent-recorder.service.js";

type ConversionName = "Purchase" | "CompleteRegistration";

/**
 * Builds Purchase and CompleteRegistration from the choice a person made when they started the
 * payment or the identity check. It is the only code that reads those records for this purpose.
 * Whether the event may be sent is decided by the shared rule, through the marketing event service.
 */
export class CarriedConsentConversions implements IServerConversions {
  constructor(
    /** Bound to the transaction it is given, so the record is read and marked in that transaction. */
    private readonly recordsIn: (tx: Database) => IMarketingConsentRecordRepository,
    private readonly marketingEvents: IMarketingEventService,
    private readonly log: AppLogger,
  ) {}

  purchaseCaptured(
    facts: Parameters<IServerConversions["purchaseCaptured"]>[0],
    tx: Database,
  ): Promise<AfterCommit | null> {
    const actions: MarketingConsentAction[] = [{ kind: "payment", id: facts.paymentId }];
    if (facts.paymentGroupId) actions.push({ kind: "payment_group", id: facts.paymentGroupId });
    return this.convert("Purchase", actions, tx, (base) => ({
      ...base,
      name: "Purchase",
      eventId: `payment_captured_${facts.paymentId}`,
      customData: {
        lotId: facts.lotId,
        paymentId: facts.paymentId,
        valueMinor: facts.valueMinor,
        currencyCode: facts.currency,
      },
    }));
  }

  privateSalePaymentSettled(
    facts: Parameters<IServerConversions["privateSalePaymentSettled"]>[0],
    tx: Database,
  ): Promise<AfterCommit | null> {
    return this.convert(
      "Purchase",
      [{ kind: "private_sale_payment", id: facts.dealPaymentId }],
      tx,
      (base) => ({
        ...base,
        name: "Purchase",
        eventId: `private_sale_paid_${facts.dealPaymentId}`,
        customData: {
          paymentId: facts.dealPaymentId,
          valueMinor: facts.valueMinor,
          currencyCode: facts.currency,
        },
      }),
    );
  }

  identityCheckApproved(
    facts: Parameters<IServerConversions["identityCheckApproved"]>[0],
    tx: Database,
  ): Promise<AfterCommit | null> {
    return this.convert(
      "CompleteRegistration",
      [{ kind: "kyc_session", id: facts.kycSessionId }],
      tx,
      (base) => ({
        ...base,
        name: "CompleteRegistration",
        eventId: `kyc_approved_${facts.userId}`,
        customData: { kycStatus: "approved" },
      }),
    );
  }

  /**
   * Never throws. The caller is a payment capture, a group settlement or an identity approval,
   * and none of them may be undone by marketing. The database work runs in a savepoint, so a
   * failed statement is rolled back alone and the caller's transaction stays usable.
   */
  private async convert(
    name: ConversionName,
    actions: MarketingConsentAction[],
    tx: Database,
    build: (base: Omit<MarketingEventBase, "eventId">) => MarketingEvent,
  ): Promise<AfterCommit | null> {
    try {
      return await tx.transaction((savepoint) => this.convertIn(name, actions, savepoint, build));
    } catch {
      // Event name and action kinds only: the error text can carry ids and values.
      recordMarketingCarriedConversionOutcome(name, "failed");
      this.log.warn({ name, actionKind: actions[0]?.kind }, "marketing_carried_conversion_failed");
      return null;
    }
  }

  private async convertIn(
    name: ConversionName,
    actions: MarketingConsentAction[],
    tx: Database,
    build: (base: Omit<MarketingEventBase, "eventId">) => MarketingEvent,
  ): Promise<AfterCommit | null> {
    const records = this.recordsIn(tx);
    const found = await this.firstRecord(records, actions);
    if (!found) return this.stop(name, "no_record");
    if (found.record.revokedAt !== null) return this.stop(name, "revoked", found.action.kind);

    // The event is for the person who agreed: the one who started the payment or the check.
    const event = build({
      eventTime: nowUnixSeconds(),
      actionSource: "system_generated",
      userIdOrAnon: { kind: "user", userId: found.record.subjectId },
      consent: {
        marketing: true,
        analytics: false,
        basis: "consent",
        source: "carried",
        capturedAt: Math.floor(found.record.capturedAt.getTime() / 1000),
      },
      ...clickIdsOf(found.record),
    });

    // The same rule the gate and the worker apply. Checked here so a record that is too old is
    // counted, and never leaves a skipped row behind that would block a later send.
    if (!isMarketingConsentGranted(event)) return this.stop(name, "expired", found.action.kind);

    // A row with this event id already exists (a repeat): nothing new to send, record stays unused.
    if (!(await this.marketingEvents.stage(event, tx))) {
      return this.stop(name, "duplicate", found.action.kind);
    }
    await records.markUsed(found.action);
    recordMarketingCarriedConversionOutcome(name, "staged");
    return () => this.marketingEvents.enqueue(event);
  }

  /**
   * Each record is read with its row locked until the transaction ends. A withdrawal that comes
   * while the capture is open waits for it, and then also skips the event staged here (it runs
   * after this commit and matches the pending row). A withdrawal that came first is seen here as
   * `revoked_at`, because the read after the lock sees the committed revoke.
   *
   * At most one record is locked: the first action with a record wins and the loop stops, so there
   * is no second lock to order. (`revokeAllFor` locks its records in id order.)
   */
  private async firstRecord(
    records: IMarketingConsentRecordRepository,
    actions: MarketingConsentAction[],
  ): Promise<{ action: MarketingConsentAction; record: MarketingConsentRecord } | null> {
    for (const action of actions) {
      const record = await records.findByActionForUpdate(action);
      if (record) return { action, record };
    }
    return null;
  }

  /** Counts why nothing was staged. The log has the event name, the action kind and the reason only. */
  private stop(
    name: ConversionName,
    outcome: Exclude<MarketingCarriedConversionOutcome, "staged" | "flag_off" | "failed">,
    actionKind?: string,
  ): null {
    recordMarketingCarriedConversionOutcome(name, outcome);
    this.log.debug({ name, outcome, actionKind }, "marketing_carried_conversion_not_staged");
    return null;
  }
}

function clickIdsOf(record: MarketingConsentRecord): { clickIds?: ClickIds } {
  const clickIds: ClickIds = {
    ...(record.fbp ? { fbp: record.fbp } : {}),
    ...(record.fbc ? { fbc: record.fbc } : {}),
  };
  return Object.keys(clickIds).length > 0 ? { clickIds } : {};
}

/** Used when the flag is not `send`: nothing is read or staged, and each skipped event is counted. */
export class DisabledServerConversions implements IServerConversions {
  async purchaseCaptured(): Promise<null> {
    recordMarketingCarriedConversionOutcome("Purchase", "flag_off");
    return null;
  }

  async privateSalePaymentSettled(): Promise<null> {
    recordMarketingCarriedConversionOutcome("Purchase", "flag_off");
    return null;
  }

  async identityCheckApproved(): Promise<null> {
    recordMarketingCarriedConversionOutcome("CompleteRegistration", "flag_off");
    return null;
  }
}

/** Only `send` builds conversions; with `off` or `record` nothing is read or staged. */
export function serverConversionsForMode(
  mode: MarketingConsentCarryMode,
  deps: ConstructorParameters<typeof CarriedConsentConversions>,
): IServerConversions {
  return mode === "send" ? new CarriedConsentConversions(...deps) : new DisabledServerConversions();
}
