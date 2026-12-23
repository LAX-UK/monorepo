import type { HeldSettlementSale } from "@auction/domain";
import type { PayoutLine, StripeConnectRequirementError } from "@auction/types";

/**
 * A settlement to run. The period is worked out inside the settlement, after the entity is locked,
 * so two runs can never be handed overlapping periods: it ends at `periodEnd` and starts where the
 * entity's last settled period ended. `periodStart` only asks for a later start.
 */
export type CreateSettlementInput = {
  legalEntityId: string;
  /** Inclusive UTC end of the period: the moment the run is made. */
  periodEnd: Date;
  /** A start later than where the last settled period ended; left out, the run continues from it. */
  periodStart?: Date;
  /** Why staff ran it, kept in the audit event. */
  reason?: string;
  /**
   * What the person confirmed from the preview. When given, the run pays exactly this or nothing:
   * any other net, sale or deal is refused as `figures_changed`.
   */
  confirmed?: ConfirmedSettlement;
};

/** The preview a person confirmed: what the seller receives and the sales and deals that make it. */
export type ConfirmedSettlement = {
  /** What the seller receives, in pence. */
  netPence: number;
  /** The payments of the ready sales. */
  paymentIds: readonly string[];
  /** The released private-sale deals. */
  dealIds: readonly string[];
};

/** The period the settlement covers, once it has been worked out. */
export type ResolvedSettlementInput = {
  legalEntityId: string;
  periodStart: Date;
  periodEnd: Date;
  reason?: string;
  /**
   * The payments the run holds locked; only these are paid, and any other waits for the next run.
   * Left out, every payment waiting for the entity is paid.
   */
  heldPaymentIds?: ReadonlySet<string>;
  /** What the person confirmed; the run refuses to pay anything else. */
  confirmed?: ConfirmedSettlement;
  /** The clearing settings the run reads, once, inside its transaction. */
  clearing: import("@auction/domain").PayoutClearingSettings;
  /** The London day the run is made, which decides which sales have cleared. */
  today: string;
  /** The seller's open payout, found under the lock: the run adds to it, or opens one. */
  open: Extract<import("./payout-open.js").OpenPayoutLookup, { state: "open" | "none" }>;
};

export type CreateSettlementResult =
  | {
      ok: true;
      /** The seller's payout after the run (its figures are all it holds); `lines` are the ones this run added. */
      payout: import("@auction/types").Payout & { lines: PayoutLine[] };
      /** Sales left out of this payout because their seller terms are held, with the reason. */
      heldSales?: HeldSettlementSale[];
      /** Sales that did not join today (still clearing, in a dispute), with why. */
      waiting?: { paymentId: string; blockers: import("@auction/domain").PendingSaleBlocker[] }[];
      /** True when the run opened the payout; false when it added to the seller's open one. */
      created?: boolean;
    }
  | {
      ok: false;
      /**
       * `figures_changed`: the run would pay something other than what was confirmed (a sale became
       * ready or was paid, a deal was released, an amount moved). Nothing is stored.
       */
      reason:
        | "no_pending_payments"
        | "figures_changed"
        /** A hold, the settlement period or when it starts is not set on this site: nothing is prepared. */
        | "not_preparable"
        /** The seller's open payout is frozen (being paid): it takes no line. */
        | "payout_frozen"
        /** The seller has several open payouts, left from before one per seller: they are combined first. */
        | "needs_combining"
        | import("@auction/domain").SettlementPeriodRefusal;
      /** What is unset, when the reason is `not_preparable`. */
      blockers?: import("@auction/domain").PreparationBlocker[];
      /** Sales waiting that the run could not pay, because their seller terms are held. */
      heldSales?: HeldSettlementSale[];
      /** Sales that did not join today (still clearing, in a dispute), with why. */
      waiting?: { paymentId: string; blockers: import("@auction/domain").PendingSaleBlocker[] }[];
    };

export type BulkPayoutSettlementItemResult = {
  legalEntityId: string;
  outcome: "created" | "skipped" | "error";
  payoutId?: string;
  reason?: string;
  message?: string;
};

export type BulkPayoutSettlementResult = {
  eligibleEntityCount: number;
  createdCount: number;
  items: BulkPayoutSettlementItemResult[];
};

export type InitiateTransferResult =
  | { ok: true; stripeTransferId: string }
  | {
      ok: false;
      reason:
        | "stripe_not_configured"
        | "internal_misconfiguration"
        | "payout_not_found"
        | "payout_already_processed"
        | "payout_has_line_transfers"
        | "payout_changed"
        | "entity_not_found"
        | "no_connect_account"
        | "connect_not_ready"
        | "negative_net_amount"
        | "dispute_awaiting_allocation"
        | "paid_outside_stripe"
        | "transfer_blocked"
        | "source_charge_unavailable"
        | "source_lookup_failed"
        | "stripe_error";
      stripeErrorCode?: string;
      stripeErrorMessage?: string;
    };

/** How a transfer attempt treats the payout it starts from. */
export type InitiateTransferOptions = {
  keepScheduledOnTransferFailure?: boolean;
  /**
   * Start from a payout whose earlier transfer failed instead of a scheduled one. The payout stays
   * failed until the new transfer is accepted, so the settlement cron never competes with it.
   */
  retryFailed?: boolean;
  /**
   * The net the caller showed a person before they confirmed. The transfer is refused with
   * `payout_changed` when the payout's net is anything else, so the amount sent is the one agreed.
   */
  expectedNetAmount?: string;
  /**
   * The transfer must be funded by the buyer's payment (a source charge). When none can be found
   * for the payout, it is refused with `source_charge_unavailable` instead of being sent from the
   * platform's own balance.
   */
  requireSourceCharge?: boolean;
};

/** Whether a Stripe transfer staff name can stand as a payout's transfer. */
export type TransferAdoptionVerification =
  | { ok: true; stripeTransferId: string }
  | {
      ok: false;
      reason:
        | "stripe_not_configured"
        | "internal_misconfiguration"
        | "payout_not_found"
        | "no_connect_account"
        | "transfer_not_found"
        | "stripe_error"
        | "transfer_belongs_to_other_payout"
        | "transfer_not_for_this_payout"
        | "transfer_reversed"
        | "destination_mismatch"
        | "currency_mismatch"
        | "amount_mismatch";
    };

export type BulkSettlementEntityOutcomeLog = {
  legalEntityId: string;
  payoutId?: string;
  resume?: boolean;
  outcome:
    | "settlement_skipped"
    | "settlement_db_error"
    | "transfer_initiated"
    | "transfer_failed"
    | "connect_not_ready"
    | "committed_no_transfer"
    | "transfer_skipped"
    | "transfer_blocked";
  reason?: string;
  stripeTransferId?: string;
  stripeErrorCode?: string;
};

export type BulkSettlementTransferPort = {
  initiateTransfer: (
    payoutId: string,
    opts?: InitiateTransferOptions,
  ) => Promise<InitiateTransferResult>;
  onEntityOutcome?: (row: BulkSettlementEntityOutcomeLog) => void;
};

export type BulkSettlementWithTransfersResult = {
  settlement: BulkPayoutSettlementResult;
  transfers: {
    items: BulkSettlementEntityOutcomeLog[];
    summary: {
      totalTransferAttempts: number;
      byOutcome: Record<string, number>;
    };
  };
};

export type ConnectAccountStatus = {
  stripeAccountId: string | null;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsCurrentlyDue: string[];
  requirementsErrors: StripeConnectRequirementError[];
  disabledReason: string | null;
  ready: boolean;
  syncDegraded?: boolean;
};

export interface IConnectAccountReadinessSync {
  syncAccountFromStripe(legalEntityId: string): Promise<ConnectAccountStatus>;
}
