import type { Database } from "@auction/db";
import { holdStartAt } from "@auction/domain";
import type { InvoiceDueDateExtender } from "@auction/finance-runtime";
import type { IKycSessionRepository } from "@auction/persistence/interfaces";
import type { KycVerification, UserKycStatus } from "@auction/types";
import type { AfterCommit, IServerConversions } from "../interfaces/server-conversions.js";
import { containConversion } from "../marketing/contain-conversion.js";
import type {
  KycDecisionApplyResult,
  KycOutcomeNotice,
  KycResubmissionNotice,
} from "./kyc-contracts.js";
import { buildKycUserFeedback, mergeKycDecisionPayload } from "./kyc-user-feedback.js";

export type KycVerifiedFields = {
  verifiedFirstName: string | null;
  verifiedLastName: string | null;
  verifiedDateOfBirth: Date | null;
  verifiedIdNumberLast4: string | null;
  verifiedIdCountry: string | null;
  verifiedIdType: string | null;
  verifiedIdExpiry: Date | null;
  verifiedGender: string | null;
  verifiedNationality: string | null;
  verifiedCitizenship: string | null;
  verifiedPlaceOfBirth: string | null;
  verifiedYearOfBirth: string | null;
  verifiedIdNumber: string | null;
  verifiedDocState: string | null;
  verifiedIdValidFrom: Date | null;
  decisionRiskScore: string | null;
  decisionIpCountry: string | null;
};

export type KycDecisionApplyInput = {
  providerSessionId: string;
  providerAttemptId: string | null;
  verificationStatus: KycVerification["status"];
  userKycUpdate: {
    setStatus: UserKycStatus | null;
    verifiedAt: Date | null;
    incrementRetry: boolean;
  };
  verifiedFields: KycVerifiedFields;
  decisionPayload: Record<string, unknown>;
  decisionAt: Date | null;
  isApproved: boolean;
};

const TERMINAL_VERIFICATION_STATUSES = new Set<KycVerification["status"]>(["verified", "canceled"]);

/** Applies a normalized KYC decision to persistence and user columns. */
export class KycDecisionProcessor {
  constructor(
    private readonly repo: IKycSessionRepository,
    /** Moves the due dates of a verified buyer's invoices, which were owed while held. */
    private readonly invoiceTerms: Pick<InvoiceDueDateExtender, "extendOpenInvoices"> | null = null,
    /** Sends the sign-up conversion when the person agreed to it; this class passes facts only. */
    private readonly serverConversions: IServerConversions | null = null,
  ) {}

  async apply(input: KycDecisionApplyInput, tx: Database): Promise<KycDecisionApplyResult> {
    const existing = await this.repo.findByProviderSessionId(input.providerSessionId, tx);
    if (!existing) {
      return { verification: null, appliedUserKycUpdate: false, shouldProgressIndividuals: false };
    }

    const userState = await this.repo.getUserKycState(existing.userId, tx);
    const userAlreadyApproved = userState?.kycStatus === "approved";
    const verificationTerminal = TERMINAL_VERIFICATION_STATUSES.has(existing.status);
    const skipVerificationDowngrade = verificationTerminal && !input.isApproved;
    const skipUserDowngrade = userAlreadyApproved && !input.isApproved;

    let updated = existing;
    if (!skipVerificationDowngrade) {
      const existingPayload = await this.repo.getDecisionPayload(existing.id, tx);
      updated = await this.repo.update(
        existing.id,
        {
          status: input.verificationStatus,
          providerAttemptId: input.providerAttemptId,
          decisionAt: input.decisionAt,
          decisionPayload: mergeKycDecisionPayload(existingPayload, input.decisionPayload),
          verifiedFirstName: input.verifiedFields.verifiedFirstName,
          verifiedLastName: input.verifiedFields.verifiedLastName,
          verifiedDateOfBirth: input.verifiedFields.verifiedDateOfBirth,
          verifiedIdNumberLast4: input.verifiedFields.verifiedIdNumberLast4,
          verifiedIdCountry: input.verifiedFields.verifiedIdCountry,
          verifiedIdType: input.verifiedFields.verifiedIdType,
          verifiedIdExpiry: input.verifiedFields.verifiedIdExpiry,
          verifiedGender: input.verifiedFields.verifiedGender,
          verifiedNationality: input.verifiedFields.verifiedNationality,
          verifiedCitizenship: input.verifiedFields.verifiedCitizenship,
          verifiedPlaceOfBirth: input.verifiedFields.verifiedPlaceOfBirth,
          verifiedYearOfBirth: input.verifiedFields.verifiedYearOfBirth,
          verifiedIdNumber: input.verifiedFields.verifiedIdNumber,
          verifiedDocState: input.verifiedFields.verifiedDocState,
          verifiedIdValidFrom: input.verifiedFields.verifiedIdValidFrom,
          decisionRiskScore: input.verifiedFields.decisionRiskScore,
          decisionIpCountry: input.verifiedFields.decisionIpCountry,
        },
        tx,
      );
    }

    const webhookState = await this.repo.getUserKycWebhookState(existing.userId, tx);
    const isCurrentSession =
      Boolean(webhookState) && webhookState?.currentKycSessionId === existing.providerSessionId;

    const { setStatus, verifiedAt, incrementRetry } = input.userKycUpdate;

    let appliedUserKycUpdate = false;
    let shouldProgressIndividuals = false;
    let resubmissionNotify: KycResubmissionNotice | undefined;
    let outcomeNotify: KycOutcomeNotice | undefined;
    let conversionAfterCommit: AfterCommit | undefined;

    if (isCurrentSession) {
      if (setStatus !== null && !skipUserDowngrade) {
        if (!userAlreadyApproved) {
          await this.repo.setUserKycStatus(existing.userId, setStatus, verifiedAt, tx);
          if (input.isApproved) {
            const conversions = this.serverConversions;
            conversionAfterCommit =
              (await containConversion(
                "CompleteRegistration",
                conversions &&
                  (() =>
                    conversions.identityCheckApproved(
                      { kycSessionId: existing.id, userId: existing.userId },
                      tx,
                    )),
              )) ?? undefined;
          }
        }
        if (setStatus === "approved" && !userAlreadyApproved) {
          // A personal buyer was held until now: their invoices' terms run from the release,
          // moved in the same transaction as the verification.
          await this.invoiceTerms?.extendOpenInvoices(
            {
              kind: "winner",
              userId: existing.userId,
              personalAccountsOnly: true,
              // Held since the identity last stopped being approved, or from the start if never.
              holdStartedAt: holdStartAt(userState?.identityHeldSince),
            },
            new Date(),
            tx,
          );
        }
        appliedUserKycUpdate = true;
      }
      if (incrementRetry && !userAlreadyApproved) {
        await this.repo.incrementUserKycRetryCount(existing.userId, tx);
        appliedUserKycUpdate = true;
      }
      shouldProgressIndividuals = input.isApproved && !userAlreadyApproved;
      const outcome = decisionOutcome(input, appliedUserKycUpdate, userAlreadyApproved);
      if (outcome) {
        outcomeNotify = {
          userId: existing.userId,
          outcome,
          providerSessionId: input.providerSessionId,
          providerAttemptId: input.providerAttemptId,
        };
      }
      if (
        input.verificationStatus === "requires_input" &&
        appliedUserKycUpdate &&
        !userAlreadyApproved
      ) {
        const mergedPayload = mergeKycDecisionPayload(
          await this.repo.getDecisionPayload(existing.id, tx),
          input.decisionPayload,
        );
        resubmissionNotify = {
          userId: existing.userId,
          providerSessionId: input.providerSessionId,
          providerAttemptId: input.providerAttemptId,
          feedback: buildKycUserFeedback({
            userStatus: setStatus ?? userState?.kycStatus ?? "pending",
            latestSessionStatus: input.verificationStatus,
            requiresKyc: false,
            decisionPayload: mergedPayload,
          }),
        };
      }
    } else {
      console.warn(
        JSON.stringify({
          msg: "kyc_webhook_stale_session",
          userId: existing.userId,
          sessionInWebhook: input.providerSessionId,
          userCurrentSessionId: webhookState?.currentKycSessionId ?? null,
        }),
      );
    }

    if (skipUserDowngrade || skipVerificationDowngrade) {
      console.warn(
        JSON.stringify({
          msg: "kyc_webhook_decision_downgrade_skipped",
          userId: existing.userId,
          sessionInWebhook: input.providerSessionId,
          userAlreadyApproved,
          verificationTerminal,
          incomingApproved: input.isApproved,
        }),
      );
    }

    return {
      verification: updated,
      appliedUserKycUpdate,
      shouldProgressIndividuals,
      ...(resubmissionNotify ? { resubmissionNotify } : {}),
      ...(outcomeNotify ? { outcomeNotify } : {}),
      ...(conversionAfterCommit ? { conversionAfterCommit } : {}),
    };
  }
}

/**
 * The outcome worth telling the person about: their current check was approved, or declined.
 * Anything else (more information needed, expired, still being checked) is not an outcome yet,
 * and a decision for someone already verified changes nothing.
 */
function decisionOutcome(
  input: KycDecisionApplyInput,
  appliedUserKycUpdate: boolean,
  userAlreadyApproved: boolean,
): "approved" | "declined" | null {
  if (!appliedUserKycUpdate || userAlreadyApproved) return null;
  if (input.isApproved) return "approved";
  return input.userKycUpdate.setStatus === "rejected" ? "declined" : null;
}
