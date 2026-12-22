import type {
  IMarketingConsentRecordRepository,
  MarketingConsentAction,
} from "@auction/persistence/interfaces";
import type { AppLogger } from "../../lib/logger.js";
import { recordMarketingConsentRecordOutcome } from "../../lib/marketing-consent-record-metrics.js";
import type {
  IMarketingConsentRecorder,
  MarketingConsentRequest,
  MarketingConsentRevokeReason,
} from "../interfaces/marketing-consent-recorder.js";

export type MarketingConsentCarryMode = "off" | "record" | "send";

/** Writes and revokes carried-consent records; with the flag `off` it does nothing. */
export class MarketingConsentRecorder implements IMarketingConsentRecorder {
  constructor(
    private readonly records: IMarketingConsentRecordRepository,
    private readonly mode: MarketingConsentCarryMode,
    private readonly log: AppLogger,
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
    try {
      revoked = await this.records.revokeAllFor(subjectId, reason, chosenBefore);
    } catch (error) {
      recordMarketingConsentRecordOutcome("all", "failed");
      throw error;
    }
    recordMarketingConsentRecordOutcome(
      "all",
      reason === "withdrawn" ? "revoked_withdrawn" : "revoked_restart",
      revoked,
    );
    return revoked;
  }
}
