import type { Database } from "@auction/db";
import { payoutLineNoteVisible } from "@auction/domain";
import {
  type ISettlementSellerTerms,
  clearingSettingsForTx,
  settlementSellerTermsForTx,
} from "@auction/finance-runtime";
import type {
  IPayoutClearingSettingsReader,
  IPayoutProcessorReader,
  IPayoutRepository,
  IPrivateSaleDealPayoutStore,
} from "@auction/persistence/interfaces";
import type { CreatePayoutAdjustmentInput, Payout, PayoutLineKind } from "@auction/types";
import type { IDomainEventSink } from "./domain-event-sink.js";
import type { IPayoutAdjustmentService } from "./interfaces/payout-adjustment.js";
import type {
  AdminListPayoutsFilter,
  BulkPayoutSettlementResult,
  BulkSettlementTransferPort,
  BulkSettlementWithTransfersResult,
  CreateSettlementInput,
  CreateSettlementResult,
  IPayoutService,
  ListPayoutsFilter,
  MarkPaidInput,
  PayoutWithLines,
  PendingPayoutPreview,
  RecordTransferReversalsInput,
  StripeTransferReconciliationInput,
  StripeTransferReversalsOutcome,
} from "./interfaces/payout.js";
import {
  PayoutNotFoundError,
  PayoutPermissionError,
  type PayoutReversalActor,
} from "./interfaces/payout.js";

export type {
  IPayoutAdminService,
  IPayoutMaintenanceService,
  IPayoutSellerService,
  IPayoutService,
  IPayoutSettlementService,
} from "./interfaces/payout.js";
import {
  addAdjustment,
  adminList,
  adminListPage,
  adminManualReverse,
  adminSettlementPreview,
  adoptBlockedTransfer,
  markPaid,
  previewPending,
  reconcileStripeTransfer,
  releaseBlockedPayout,
} from "./payout/payout-admin.js";
import { runBulkSettlementWithTransfers } from "./payout/payout-bulk-transfer.js";
import {
  type PayoutServiceDeps,
  dealPayoutsForTx,
  payoutProcessorReaderForTx,
  payoutRepoForTx,
} from "./payout/payout-helpers.js";
import type { IPayoutProblemNotifier } from "./payout/payout-problem-notifier.js";
import type { IPayoutReversalAlerts } from "./payout/payout-reversal-alerts.js";
import { recordTransferReversals } from "./payout/payout-reversals.js";
import {
  createSettlement,
  moveHeldLineBack,
  moveLineToNextPayout,
  runBulkSettlement,
} from "./payout/payout-settlement.js";

export class PayoutService implements IPayoutService {
  private readonly deps: PayoutServiceDeps;

  constructor(
    repo: IPayoutRepository,
    transactionRunner?: import("@auction/persistence/interfaces").ITransactionRunner,
    domainEventSink?: IDomainEventSink,
    payoutAdjustments?: IPayoutAdjustmentService,
    repoForTx?: (tx: Database) => IPayoutRepository,
    processorsForTx: (tx: Database) => IPayoutProcessorReader = payoutProcessorReaderForTx,
    problemNotifier?: IPayoutProblemNotifier,
    dealPayouts?: IPrivateSaleDealPayoutStore,
    sellerTermsForTx: (tx: Database) => ISettlementSellerTerms = settlementSellerTermsForTx,
    saleLabels?: import("@auction/persistence/interfaces").IStaffSaleLabelsReader,
    clearingSettings: (tx: Database) => IPayoutClearingSettingsReader = clearingSettingsForTx,
    reversalAlerts?: IPayoutReversalAlerts,
  ) {
    this.deps = {
      repo,
      transactionRunner: transactionRunner ?? null,
      domainEventSink,
      payoutAdjustments,
      payoutRepoForTx:
        repoForTx ?? (transactionRunner ? (tx) => payoutRepoForTx(repo, tx) : () => repo),
      payoutProcessorsForTx: processorsForTx,
      problemNotifier,
      dealPayouts,
      dealPayoutsForTx: dealPayouts && transactionRunner ? dealPayoutsForTx : undefined,
      sellerTermsForTx,
      clearingSettingsForTx: clearingSettings,
      saleLabels,
      reversalAlerts,
    };
  }

  async listForLegalEntity(
    legalEntityId: string,
    filter: ListPayoutsFilter = {},
  ): Promise<Payout[]> {
    return await this.deps.repo.list({
      legalEntityId,
      ...(filter.status !== undefined ? { status: filter.status } : {}),
      ...(filter.limit !== undefined ? { limit: filter.limit } : {}),
      ...(filter.offset !== undefined ? { offset: filter.offset } : {}),
    });
  }

  async getById(legalEntityId: string, payoutId: string): Promise<PayoutWithLines> {
    const found = await this.deps.repo.findById(payoutId);
    if (!found) throw new PayoutNotFoundError();
    if (found.legalEntityId !== legalEntityId) {
      throw new PayoutPermissionError("not_owner_of_payout");
    }
    // The seller reads these lines: a repayment's note (a transfer or bank reference) stays with staff.
    const lines = (await this.deps.repo.listLines(payoutId)).map((line) =>
      payoutLineNoteVisible(line.kind, "seller") ? line : { ...line, note: null },
    );
    return { ...found, lines };
  }

  previewPending(legalEntityId: string): Promise<PendingPayoutPreview> {
    return previewPending(this.deps, legalEntityId);
  }

  adminList(filter: AdminListPayoutsFilter = {}): Promise<Payout[]> {
    return adminList(this.deps, filter);
  }

  adminListPage(
    filter: AdminListPayoutsFilter & { limit: number; offset: number },
  ): Promise<import("./admin/admin-payout-list-query.service.js").AdminPayoutListPage> {
    return adminListPage(this.deps, filter);
  }

  adminSettlementPreview(legalEntityId: string) {
    return adminSettlementPreview(this.deps, legalEntityId);
  }

  createSettlement(
    actorUserId: string | null,
    input: CreateSettlementInput,
  ): Promise<CreateSettlementResult> {
    return createSettlement(this.deps, actorUserId, input);
  }

  moveLineToNextPayout(
    actorUserId: string,
    input: { payoutId: string; lineId: string; reason: string },
  ) {
    return moveLineToNextPayout(this.deps, actorUserId, input);
  }

  moveHeldLineBack(actorUserId: string, input: { lineId: string; reason: string }) {
    return moveHeldLineBack(this.deps, actorUserId, input);
  }

  runBulkSettlement(
    actorUserId: string | null,
    opts?: { periodEnd?: Date },
  ): Promise<BulkPayoutSettlementResult> {
    return runBulkSettlement(this.deps, actorUserId, opts);
  }

  runBulkSettlementWithTransfers(
    actorUserId: string | null,
    port: BulkSettlementTransferPort,
    opts?: { periodEnd?: Date },
  ): Promise<BulkSettlementWithTransfersResult> {
    return runBulkSettlementWithTransfers(this.deps, actorUserId, port, opts);
  }

  addAdjustment(
    actorUserId: string,
    payoutId: string,
    input: CreatePayoutAdjustmentInput,
    kind: PayoutLineKind = "adjustment",
  ): Promise<PayoutWithLines> {
    return addAdjustment(this.deps, actorUserId, payoutId, input, kind);
  }

  markPaid(actorUserId: string, payoutId: string, input: MarkPaidInput): Promise<Payout> {
    return markPaid(this.deps, actorUserId, payoutId, input);
  }

  adoptBlockedTransfer(
    actorUserId: string,
    payoutId: string,
    input: { stripeTransferId: string; reason: string },
  ): Promise<Payout> {
    return adoptBlockedTransfer(this.deps, actorUserId, payoutId, input);
  }

  releaseBlockedPayout(
    actorUserId: string,
    payoutId: string,
    input: { reason: string; noLiveTransferConfirmed: true },
  ): Promise<Payout> {
    return releaseBlockedPayout(this.deps, actorUserId, payoutId, input);
  }

  reconcileStripeTransfer(input: StripeTransferReconciliationInput): Promise<Payout | null> {
    return reconcileStripeTransfer(this.deps, input);
  }

  recordTransferReversals(
    input: RecordTransferReversalsInput,
  ): Promise<StripeTransferReversalsOutcome> {
    return recordTransferReversals(this.deps, input);
  }

  adminManualReverse(
    actor: PayoutReversalActor,
    payoutId: string,
    input: { reason: string },
  ): Promise<Payout> {
    return adminManualReverse(this.deps, actor, payoutId, input);
  }
}
