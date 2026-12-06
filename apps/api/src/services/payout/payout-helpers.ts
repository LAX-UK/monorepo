import type { Database } from "@auction/db";
import type { ISettlementSellerTerms } from "@auction/finance-runtime";
import type {
  IPayoutProcessorReader,
  IPayoutRecoveryRepository,
  IPayoutRepository,
  IPrivateSaleDealPayoutStore,
} from "@auction/persistence/interfaces";
import {
  DrizzlePayoutRecoveryRepository,
  DrizzlePayoutRepository,
  DrizzlePrivateSaleDealPayoutStore,
} from "@auction/persistence/repositories";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IPayoutAdjustmentService } from "../interfaces/payout-adjustment.js";
import type { IPayoutProblemNotifier } from "./payout-problem-notifier.js";
import type { IPayoutReversalAlerts } from "./payout-reversal-alerts.js";

/** Resolve payout repo for a transaction scope. */
export function payoutRepoForTx(_rootRepo: IPayoutRepository, tx: Database): IPayoutRepository {
  return new DrizzlePayoutRepository(tx);
}

/** Resolve the records of transfer reversals and recoveries, for a transaction scope. */
export function payoutRecoveryRepoForTx(tx: Database): IPayoutRecoveryRepository {
  return new DrizzlePayoutRecoveryRepository(tx);
}

/** Resolve the released private sale deals a payout run settles, for a transaction scope. */
export function dealPayoutsForTx(tx: Database): IPrivateSaleDealPayoutStore {
  return new DrizzlePrivateSaleDealPayoutStore(tx);
}

/** Resolve who processed a payout, inside a transaction scope. */
export function payoutProcessorReaderForTx(tx: Database): IPayoutProcessorReader {
  return new DrizzlePayoutRepository(tx);
}

/** Resolved deps record built once in PayoutService constructor (post-default coalescing). */
export type PayoutServiceDeps = {
  repo: IPayoutRepository;
  transactionRunner: import("@auction/persistence/interfaces").ITransactionRunner | null;
  domainEventSink: IDomainEventSink | undefined;
  payoutAdjustments: IPayoutAdjustmentService | undefined;
  payoutRepoForTx: (tx: Database) => IPayoutRepository;
  payoutProcessorsForTx: (tx: Database) => IPayoutProcessorReader;
  /** Released private sale deals the settlement run also pays out; `undefined` where unused. */
  dealPayouts?: IPrivateSaleDealPayoutStore | undefined;
  dealPayoutsForTx?: ((tx: Database) => IPrivateSaleDealPayoutStore) | undefined;
  /** Tells the account when a payout fails or is reversed; told after the change commits. */
  problemNotifier?: IPayoutProblemNotifier | undefined;
  /** Tells finance when a Stripe reversal of a seller transfer could not be recorded or cleared nothing owed. */
  reversalAlerts?: IPayoutReversalAlerts | undefined;
  /** Where each sale stands for a payout run: paid from its seller terms, held, or LAX's own. */
  sellerTermsForTx: (tx: Database) => ISettlementSellerTerms;
  /** The finance settings that decide which sales have cleared; unset, nothing is prepared. */
  clearingSettingsForTx: (
    tx: Database,
  ) => import("@auction/persistence/interfaces").IPayoutClearingSettingsReader;
  /** Names each sale's lot and agreement on the settlement preview; left out where unused. */
  saleLabels?: import("@auction/persistence/interfaces").IStaffSaleLabelsReader | undefined;
};

export const DEFAULT_CURRENCY = "GBP";
