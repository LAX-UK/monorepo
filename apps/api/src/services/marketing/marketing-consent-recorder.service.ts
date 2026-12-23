import type { Database } from "@auction/db";
import type {
  IMarketingConsentRecordRepository,
  ITransactionRunner,
  MarketingConsentAction,
} from "@auction/persistence/interfaces";
import type { AppLogger } from "../../lib/logger.js";
import { recordMarketingConsentRecordOutcome } from "../../lib/marketing-consent-record-metrics.js";
import type {
  IMarketingConsentRecorder,
  MarketingConsentRequest,
  MarketingConsentRevokeReason,
} from "../interfaces/marketing-consent-recorder.js";
import type { IMarketingEventOutboxRepository } from "../interfaces/marketing-event-outbox.js";

const CONSENT_WITHDRAWN_REASON = "consent_withdrawn";

export type MarketingConsentCarryMode = "off" | "record" | "send";

/**
 * What a withdrawal also has to reach: events already staged from the person's carried consent.
 * Every unsent carried row of the person is skipped in the transaction that revokes the records
 * (the age of the consent behind a row is not compared: skipping more is the safe side).
 *
 * A row the worker has claimed is skipped too. That is the stop request: the worker checks the
 * row before it sends and writes no retry or reset over a skipped row (see the worker's outbox
 * repository). A request already handed to the provider cannot be recalled, and that is the one
 * case this does not stop. A capture that is still open when the withdrawal arrives is ordered by
 * the row lock the conversion takes on the record: the withdrawal waits for it and then skips the
 * row it staged.
 *
 * The alternative, a worker that re-reads the record before it sends, needs a link from the event
 * to its record (the event carries none).
 */
export type CarriedConsentWithdrawal = {
  transactions: ITransactionRunner;
  /** The records, bound to the transaction they are given. */
  recordsIn: (tx: Database) => IMarketingConsentRecordRepository;
  outbox: IMarketingEventOutboxRepository;
};

/** Writes and revokes carried-consent records; with the flag `off` it does nothing. */
export class MarketingConsentRecorder implements IMarketingConsentRecorder {
  constructor(
    private readonly records: IMarketingConsentRecordRepository,
    private readonly mode: MarketingConsentCarryMode,
    private readonly log: AppLogger,
    private readonly withdrawal: CarriedConsentWithdrawal,
  ) {}

  async record(
    action: MarketingConsentAction,
    subjectId: string,
    requestConsent: MarketingConsentRequest,
  ): Promise<void> {
    if (this.mode === "off" || !requestConsent.ownRequest) return;
    try {
      if (!requestConsent.marketingGranted) {
        // The latest start wins: a "no" must never be hidden by an earlier "yes".
        if (await this.records.revokeForAction(action, "denied_on_restart")) {
          recordMarketingConsentRecordOutcome(action.kind, "revoked_restart");
        }
        return;
      }
      const meta = requestConsent.meta;
      if (!meta?.chosenAt) return;
      const saved = await this.records.upsert({
        subjectId,
        action,
        consentVersion: meta.version,
        consentChosenAt: meta.chosenAt,
        marketingOffered: meta.marketingOffered,
        fbp: requestConsent.clickIds?.fbp ?? null,
        fbc: requestConsent.clickIds?.fbc ?? null,
      });
      if (saved.revokedAt === null) recordMarketingConsentRecordOutcome(action.kind, "recorded");
    } catch {
      // Values are personal data: only the action kind is logged.
      recordMarketingConsentRecordOutcome(action.kind, "failed");
      this.log.warn({ actionKind: action.kind }, "marketing_consent_record_failed");
    }
  }

  async revokeAllFor(
    subjectId: string,
    reason: MarketingConsentRevokeReason,
    chosenBefore: Date,
  ): Promise<number> {
    if (this.mode === "off") return 0;
    let revoked: number;
    let pendingSkipped: number;
    try {
      ({ revoked, pendingSkipped } = await this.withdrawal.transactions.runInTransaction(
        async (tx) => {
          const count = await this.withdrawal
            .recordsIn(tx)
            .revokeAllFor(subjectId, reason, chosenBefore);
          const skipped = await this.withdrawal.outbox.skipUnsentCarriedFor(
            subjectId,
            CONSENT_WITHDRAWN_REASON,
            tx,
          );
          return { revoked: count, pendingSkipped: skipped };
        },
      ));
    } catch (error) {
      recordMarketingConsentRecordOutcome("all", "failed");
      throw error;
    }
    recordMarketingConsentRecordOutcome("all", "pending_skipped", pendingSkipped);
    recordMarketingConsentRecordOutcome(
      "all",
      reason === "withdrawn" ? "revoked_withdrawn" : "revoked_restart",
      revoked,
    );
    return revoked;
  }
}
