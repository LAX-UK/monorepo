import type { HeldSettlementSale, SettlementPeriodRefusal } from "@auction/domain";
import type {
  CreatePayoutAdjustmentInput,
  Payout,
  PayoutLine,
  PayoutLineKind,
  PayoutStatus,
  StaffRoles,
} from "@auction/types";
import type { InitiateTransferResult } from "./stripe-connect.js";

/** Aggregate row used by the seller "next payout" tile. */
/** How a sale is named on the preview: its lot and the agreement its rate comes from. */
export type PendingPreviewSaleLabel = {
  lotNumber: number | null;
  lotTitle: string | null;
  agreement: {
    reference: string;
    submissionId: string;
    signedAt: Date | null;
    source: "online" | "recorded";
  } | null;
};

/** One waiting sale on the settlement preview, every figure from its snapshot, in pence. */
export type PendingPreviewSale = PendingPreviewSaleLabel &
  (
    | {
        kind: "ready";
        paymentId: string;
        lotId: string;
        hammerPence: number;
        commissionBps: number;
        commissionPence: number;
        commissionVatTreatment: "standard" | "not_registered";
        commissionVatBps: number;
        commissionVatPence: number;
        refundChargePence: number;
        netPence: number;
      }
    | {
        kind: "held";
        paymentId: string;
        lotId: string | null;
        reason: import("@auction/domain").SellerTermsHeldReason;
        hammerPence: number | null;
      }
  );

/** A released private-sale deal the run would pay, in pence. */
export type PendingPreviewDeal = {
  dealId: string;
  reference: string;
  pricePence: number;
  commissionPence: number;
  costsPence: number;
  /** What the seller is charged for part refunds the buyer had before the payout. */
  refundChargePence: number;
  /** What the seller receives, after that charge. */
  netPence: number;
};

/** The preview a person confirmed: the run refuses to pay anything else. */
export type ConfirmedSettlement = {
  netPence: number;
  paymentIds: readonly string[];
  dealIds: readonly string[];
};

/** The preview's totals: the ready lines and the deals added up, nothing else. */
export type PendingPreviewTotals = {
  hammerPence: number;
  commissionPence: number;
  commissionVatPence: number;
  refundChargePence: number;
  /** The deals' prices, less their commission and costs, are in `dealsNetPence`. */
  dealsNetPence: number;
  /** What the seller receives: the ready sales and the deals. */
  netPence: number;
};

export type PendingPayoutPreview = {
  /** Every waiting sale, ready or held, in capture order. */
  sales?: PendingPreviewSale[];
  /** Every released private-sale deal the run would pay. */
  deals?: PendingPreviewDeal[];
  totals?: PendingPreviewTotals;
  /** Sum of payments captured but not yet allocated to a payout. */
  pendingGross: string;
  pendingPlatformFee: string;
  pendingNet: string;
  /** Number of payments that would be in the next payout. */
  paymentCount: number;
  /** Paid sales the next payout would leave out, because their seller terms are held. */
  heldCount?: number;
  currency: string;
  /** Capture time of the oldest payment waiting, when any is. */
  earliestCapturedAt?: Date | null;
  /** Waiting sales the run would not add today (still clearing, or in a dispute). */
  waitingCount?: number;
  /** What is unset when the run would prepare nothing on this site; null when it can run. */
  notPreparable?: import("@auction/domain").PreparationBlocker[] | null;
};

export type PayoutWithLines = Payout & { lines: PayoutLine[] };

export type ListPayoutsFilter = {
  status?: PayoutStatus;
  limit?: number;
  offset?: number;
};

export type AdminListPayoutsFilter = ListPayoutsFilter & {
  legalEntityId?: string;
  /** A payout reference (PO-YYYY-XXXXXXXX), the start of a payout id, or a seller name. */
  search?: string;
  /** Only payouts still sending that the reconcile flagged (a transfer unknown for a day). */
  needsAttention?: boolean;
};

export type CreateSettlementInput = {
  legalEntityId: string;
  /** A start later than where the last settled period ended; left out, the run continues from it. */
  periodStart?: Date;
  /** Inclusive UTC end of period: the moment the run is made. */
  periodEnd: Date;
  /** Why staff ran it, kept in the audit event. */
  reason?: string;
  /** What the person confirmed from the preview; the run pays exactly this or refuses. */
  confirmed?: ConfirmedSettlement;
};

export type CreateSettlementResult =
  | { ok: true; payout: PayoutWithLines; heldSales?: HeldSettlementSale[]; created?: boolean }
  | {
      ok: false;
      reason:
        | "no_pending_payments"
        | "figures_changed"
        | "not_preparable"
        | "payout_frozen"
        | "needs_combining"
        | SettlementPeriodRefusal;
      heldSales?: HeldSettlementSale[];
      blockers?: import("@auction/domain").PreparationBlocker[];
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

/** Port for Stripe Connect transfer attempts (bulk cron injects `stripeConnectService.initiateTransfer`). */
export type BulkSettlementTransferPort = {
  initiateTransfer: (
    payoutId: string,
    opts?: { keepScheduledOnTransferFailure?: boolean },
  ) => Promise<InitiateTransferResult>;
  /** Optional structured log per entity / resume row (cron supplies a pino child). */
  onEntityOutcome?: (row: BulkSettlementEntityOutcomeLog) => void;
};

export type BulkSettlementEntityOutcomeLog = {
  legalEntityId: string;
  payoutId?: string;
  /** When true, this row came from `listScheduledPayoutsAwaitingTransfer` (retry path). */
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

export type MarkPaidInput = {
  stripeTransferId: string;
  /** Why staff marked it paid, kept in the audit event. */
  reason: string;
};

export type StripeTransferReconciliationInput = {
  stripeTransferId: string;
  /** Payout id from Stripe Transfer metadata. Preferred because transfer.created
   * can arrive before `stripe_transfer_id` is already stored locally.
   */
  payoutId?: string | undefined;
  /** Transfer status: "paid" for transfer.created/updated (transfers complete
   * synchronously), "reversed" for transfer.reversed. Note: Stripe does not
   * have transfer.paid or transfer.failed events—transfers succeed or fail
   * at creation time via the API, not asynchronously via webhooks.
   */
  status: "paid";
  /** Stripe fee in major currency units when available from expanded balance transaction. */
  stripeFee?: string | undefined;
  /** Unused—transfer failures are API errors, not webhook events. Kept for
   * compatibility with manual admin operations.
   */
  failureReason?: string | null | undefined;
  occurredAt?: Date | undefined;
};

/** The reversals Stripe lists for one transfer, each known by its own ID. */
export type RecordTransferReversalsInput = {
  stripeTransferId: string;
  /** The payout Stripe's transfer metadata names; used for a transfer paid before per-transfer records. */
  payoutId?: string | undefined;
  /** The transfer's amount in pence. */
  transferAmountMinor: number;
  reversals: ReadonlyArray<{
    id: string;
    amountMinor: number;
    /** When Stripe made it, in seconds. */
    created?: number | undefined;
    /** The request staff made for it, from the reversal's metadata. */
    requestId?: string | null | undefined;
  }>;
  stripeEventId: string;
};

export type StripeTransferReversalsOutcome = {
  /** The transfer is one of the platform's payments. */
  known: boolean;
  /** How many of the reversals were new. */
  recorded: number;
};

/** Generic permission failure surfaced from the payout service. Mapped to a
 * 403 (`forbidden`) by the routes layer.
 */
/** The staff member reversing a payout, with the roles in force for this request. */
export type PayoutReversalActor = {
  readonly userId: string;
  readonly staffRoles: StaffRoles;
};

export class PayoutPermissionError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = "PayoutPermissionError";
  }
}

export class PayoutNotFoundError extends Error {
  readonly code = "payout_not_found";
  constructor() {
    super("payout_not_found");
    this.name = "PayoutNotFoundError";
  }
}

export class PayoutStatusTransitionError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = "PayoutStatusTransitionError";
  }
}

export interface IPayoutSellerService {
  /** Seller-side: list payouts for the acting legal entity. */
  listForLegalEntity(legalEntityId: string, filter?: ListPayoutsFilter): Promise<Payout[]>;

  /** Seller-side: full payout + lines, scoped to the acting entity. */
  getById(legalEntityId: string, payoutId: string): Promise<PayoutWithLines>;

  /** Seller-side: aggregate the captured payments for the acting entity that
   * are not yet linked to a payout. Used for the "next payout" tile.
   */
  previewPending(legalEntityId: string): Promise<PendingPayoutPreview>;
}

export interface IPayoutAdminService {
  /** Admin: list payouts across all entities, with optional filter. */
  adminList(filter?: AdminListPayoutsFilter): Promise<Payout[]>;

  /** Admin: paginated list with filtered global summary. */
  adminListPage(
    filter: AdminListPayoutsFilter & { limit: number; offset: number },
  ): Promise<import("../admin/admin-payout-list-query.service.js").AdminPayoutListPage>;

  /** Admin: preview pending settlement for one legal entity. */
  adminSettlementPreview(legalEntityId: string): Promise<{
    pending: PendingPayoutPreview;
    openPayout: Payout | null;
  }>;

  /** Admin: append a manual adjustment line. Adjustments require both a
   * `note` and a positive/negative `amount`. The payout's `gross / fee /
   * net` totals are recomputed.
   */
  addAdjustment(
    actorUserId: string,
    payoutId: string,
    input: CreatePayoutAdjustmentInput,
    /** Optional kind override; defaults to "adjustment". */
    kind?: PayoutLineKind,
  ): Promise<PayoutWithLines>;

  /** Admin: transition a `scheduled` or `in_transit` payout to `paid`.
   * Requires the Stripe transfer id for audit.
   */
  markPaid(actorUserId: string, payoutId: string, input: MarkPaidInput): Promise<Payout>;

  /** Admin: a blocked payout takes a Stripe transfer staff checked: `transfer_blocked` → `in_transit`. */
  adoptBlockedTransfer(
    actorUserId: string,
    payoutId: string,
    input: { stripeTransferId: string; reason: string },
  ): Promise<Payout>;

  /** Admin: a blocked payout goes back to `failed` for a retry: `transfer_blocked` → `failed`. */
  releaseBlockedPayout(
    actorUserId: string,
    payoutId: string,
    input: { reason: string; noLiveTransferConfirmed: true },
  ): Promise<Payout>;

  /**
   * Manual reversal bookkeeping (does not call Stripe). Needs `payout.reverse`, and the actor
   * must not have processed the payout.
   */
  adminManualReverse(
    actor: PayoutReversalActor,
    payoutId: string,
    input: { reason: string },
  ): Promise<Payout>;
}

/** The outcome of moving a lot's sale out of a payout to the next one, or back into it. */
export type HeldLineMoveOutcome = import("@auction/finance-runtime").HeldLineMoveResult;

export interface IPayoutSettlementService {
  /**
   * Admin: move a lot's sale (with the refund and dispute lines for it) off the seller's open
   * payout to wait for their next one. Refused while the payout is being paid.
   */
  moveLineToNextPayout(
    actorUserId: string,
    input: { payoutId: string; lineId: string; reason: string },
  ): Promise<HeldLineMoveOutcome>;
  /** Admin: move a held lot back into the seller's open payout. */
  moveHeldLineBack(
    actorUserId: string,
    input: { lineId: string; reason: string },
  ): Promise<HeldLineMoveOutcome>;

  /** Admin: roll captured payments for an entity into a single payout
   * (settlement). Returns `no_pending_payments` when there is nothing to
   * settle.
   */
  createSettlement(
    actorUserId: string | null,
    input: CreateSettlementInput,
  ): Promise<CreateSettlementResult>;

  /** Finance automation: create a settlement payout for every legal entity
   * that currently has unlinked captured payments (`actorUserId` null for cron).
   */
  runBulkSettlement(
    actorUserId: string | null,
    opts?: { periodEnd?: Date },
  ): Promise<BulkPayoutSettlementResult>;

  /** Bulk settlement + transfer: per legal entity, commit settlement (payout +
   * lines + `payout.settlement_created`) in one DB transaction, then attempt
   * Stripe transfer outside the transaction. Processes resume rows (`scheduled`,
   * no transfer id, positive net) in a second pass. Continues after per-entity failures.
   */
  runBulkSettlementWithTransfers(
    actorUserId: string | null,
    port: BulkSettlementTransferPort,
    opts?: { periodEnd?: Date },
  ): Promise<BulkSettlementWithTransfersResult>;
}

export interface IPayoutMaintenanceService {
  /** Stripe Connect webhook reconciliation (`transfer.created`, `transfer.updated`,
   * `transfer.reversed`). Transfers complete synchronously so transfer.created
   * maps to status "paid". Idempotent: missing payouts are ignored because
   * webhook delivery can race settlement creation.
   */
  reconcileStripeTransfer(input: StripeTransferReconciliationInput): Promise<Payout | null>;
  /**
   * Stripe's `transfer.reversed`: records each reversal of the transfer once, by its reversal ID,
   * whatever order or number of times it is reported. A partial reversal leaves the payout paid.
   */
  recordTransferReversals(
    input: RecordTransferReversalsInput,
  ): Promise<StripeTransferReversalsOutcome>;
}

/** Composite payout port — prefer segregated interfaces for new callers. */
export interface IPayoutService
  extends IPayoutSellerService,
    IPayoutAdminService,
    IPayoutSettlementService,
    IPayoutMaintenanceService {}
