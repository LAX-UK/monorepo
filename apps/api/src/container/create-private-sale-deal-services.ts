import { ArtworkOfferLock } from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import type { DealInvoiceIssuer, PrivateSalePolicy } from "@auction/domain";
import type { IUnappliedMoneyRecorder } from "@auction/finance-runtime";
import type {
  IAmlHoldStore,
  IKycRepository,
  ILegalEntityMembershipReader,
  ISourceOfFundsRepository,
  IStripeRefundWatchRepository,
  ITransactionRunner,
  IUserRepository,
  IWatchlistScreeningReader,
} from "@auction/persistence/interfaces";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleDealSettlementFollowUpMarker,
  DrizzleDealWorkStore,
  DrizzleMarketingEnquiryRepository,
  DrizzleOpenLotPlaceReader,
  DrizzlePrivateSaleDealFinanceStore,
  DrizzlePrivateSaleDealPaymentRepository,
  DrizzlePrivateSaleDealPayoutStore,
  DrizzlePrivateSaleDealQueryRepository,
  DrizzlePrivateSaleDealRepository,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import type { IStripeClientFactory } from "../lib/stripe-client.js";
import { tryClaimProcessedStripeEvent } from "../lib/stripe-processed-event.js";
import type { IDomainEventSink } from "../services/domain-event-sink.js";
import type { IMediaUrlResolver } from "../services/interfaces/media-url-resolver.js";
import type {
  IEnquiryConversion,
  IPrivateSaleDealDesk,
  IPrivateSaleDealParties,
} from "../services/interfaces/private-sale-deal-desk.js";
import type { IServerConversions } from "../services/interfaces/server-conversions.js";
import type { IStripeCustomerGateway } from "../services/interfaces/stripe-customer.js";
import type { NotificationDispatcher } from "../services/notification.dispatcher.js";
import type { IProviderEventClaim } from "../services/payment-group/payment-group-settlement.service.js";
import type { PaymentTierPolicy } from "../services/payment/payment-tier.policy.js";
import { DealArtworkPresenter } from "../services/private-sale-deal/deal-artwork-presenter.js";
import { DealArtworkService } from "../services/private-sale-deal/deal-artwork.service.js";
import { ComplianceDealClearanceReader } from "../services/private-sale-deal/deal-clearance.reader.js";
import { PrivateSaleDealCommandService } from "../services/private-sale-deal/deal-command.service.js";
import { PrivateSaleDealDesk } from "../services/private-sale-deal/deal-desk.js";
import { DealInvoiceService } from "../services/private-sale-deal/deal-invoice.service.js";
import type { DealLockLinks } from "../services/private-sale-deal/deal-lock-links.js";
import { DealMarkSoldService } from "../services/private-sale-deal/deal-mark-sold.service.js";
import { DealPartyResolver } from "../services/private-sale-deal/deal-party-resolver.js";
import { PrivateSaleDealPartyService } from "../services/private-sale-deal/deal-party.service.js";
import {
  type DealPaymentScope,
  DealPaymentSettlementService,
} from "../services/private-sale-deal/deal-payment-settlement.service.js";
import { DealPaymentService } from "../services/private-sale-deal/deal-payment.service.js";
import { DealPayoutSettlementService } from "../services/private-sale-deal/deal-payout-settlement.service.js";
import { PrivateSaleDealQueryService } from "../services/private-sale-deal/deal-query.service.js";
import { DealReceiptNotifier } from "../services/private-sale-deal/deal-receipt.notifier.js";
import { ArtworkRegisterDealLock } from "../services/private-sale-deal/deal-register-lock.js";
import { DealReversalService } from "../services/private-sale-deal/deal-reversal.service.js";
import { DealSettlementFollowUpPresenter } from "../services/private-sale-deal/deal-settlement-follow-up.presenter.js";
import { DealSettlementFollowUpService } from "../services/private-sale-deal/deal-settlement-follow-up.service.js";
import { DealTransferService } from "../services/private-sale-deal/deal-transfer.service.js";
import { DealTransitionService } from "../services/private-sale-deal/deal-transition.service.js";
import { EnquiryConversionService } from "../services/private-sale-deal/enquiry-conversion.service.js";
import { privateSalePolicyFromEnv } from "../services/private-sale-deal/private-sale-policy.config.js";
import { UserRepositoryActorNames } from "../services/private-sale-deal/user-repository-actor-names.js";
import type { DealPaymentWebhookDeps } from "../services/stripe-webhook/deal-payment-webhook-handlers.js";
import { PAYMENT_WEBHOOK_EVENT_SOURCE } from "../services/stripe-webhook/payment-webhook-types.js";
import { StripeDealCheckoutGateway } from "../services/stripe/stripe-deal-checkout.gateway.js";
import type { IStripePaymentGateway } from "../services/stripe/stripe-payment-gateway.js";

export type PrivateSaleDealServices = {
  policy: PrivateSalePolicy;
  transitions: DealTransitionService;
  invoices: DealInvoiceService;
  payments: DealPaymentService;
  reversal: DealReversalService;
  payoutSettlement: DealPayoutSettlementService;
  webhooks: DealPaymentWebhookDeps;
  /** Staff work on deals: the lists, the record and every move. */
  desk: IPrivateSaleDealDesk;
  /** The daily check for settled deals whose artwork was not recorded sold. */
  settlementFollowUps: DealSettlementFollowUpService;
  /** A private sale enquiry becomes a proposed deal. */
  conversion: IEnquiryConversion;
  /** A buyer's and a seller's own deals. */
  parties: IPrivateSaleDealParties;
};

export type CreatePrivateSaleDealServicesInput = {
  db: Database;
  env: Env;
  stripeClientFactory: IStripeClientFactory;
  transactionRunner: ITransactionRunner;
  events: IDomainEventSink;
  tiers: PaymentTierPolicy;
  stripePayments: IStripePaymentGateway;
  stripeCustomers: IStripeCustomerGateway;
  users: IUserRepository;
  memberships: Pick<ILegalEntityMembershipReader, "findActiveMembership" | "ensurePersonalEntity">;
  kyc: IKycRepository;
  amlHolds: IAmlHoldStore;
  screenings: IWatchlistScreeningReader;
  sourceOfFunds: ISourceOfFundsRepository;
  /**
   * The finance system that issues invoices. There is none yet: invoices will come only from
   * the accounting system the business has chosen, so no production implementation exists.
   */
  invoiceIssuer?: DealInvoiceIssuer | null;
  /** Sends the buyer's receipt; absent where notices are not sent. */
  notificationDispatcher?: Pick<NotificationDispatcher, "dispatch"> | null;
  /** The finance task and alert for money that could not be applied. */
  unappliedMoney: Pick<IUnappliedMoneyRecorder, "record">;
  /** Turns the artwork register's refusals into messages whose links open. */
  lockLinks: DealLockLinks;
  /** Resolves an artwork's picture to an address. */
  media: Pick<IMediaUrlResolver, "resolveManyUnique">;
  /** Where a refund Stripe has not finished is kept until it is final. */
  refundWatch?: Pick<IStripeRefundWatchRepository, "watch"> | null;
  /** Sends the Purchase when the buyer agreed to it. */
  serverConversions?: IServerConversions | null;
};

/** Private sale deals: the state machine, the buyer's payment, refunds and the seller's payout. */
export function createPrivateSaleDealServices(
  input: CreatePrivateSaleDealServicesInput,
): PrivateSaleDealServices {
  const { db, env, events } = input;
  const policy = privateSalePolicyFromEnv(env);
  const deals = new DrizzlePrivateSaleDealRepository(db);
  const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
  const finance = new DrizzlePrivateSaleDealFinanceStore(db);
  const payouts = new DrizzlePrivateSaleDealPayoutStore(db);

  const clearance = new ComplianceDealClearanceReader({
    kyc: input.kyc,
    amlHolds: input.amlHolds,
    screenings: input.screenings,
    sourceOfFunds: input.sourceOfFunds,
    deals: finance,
    sourceOfFundsValidityDays: env.SOF_APPROVAL_VALIDITY_DAYS,
  });
  const registerForTx = (executor: Database) =>
    new ArtworkRegisterDealLock<Database>(
      executor,
      (session) =>
        new ArtworkOfferLock(new DrizzleArtworkRegisterRepository(db).withExecutor(session)),
    );
  const transitionScopeForTx = (tx: Database) => ({
    deals: new DrizzlePrivateSaleDealRepository(tx),
    events: events.withTx(tx),
    register: registerForTx(tx),
  });
  const transitions = new DealTransitionService({
    scope: { deals, events },
    inTransaction: { runner: input.transactionRunner, scopeForTx: transitionScopeForTx },
    clearance,
    policy,
  });
  const scopeForTx = (tx: Database): DealPaymentScope => ({
    ...transitionScopeForTx(tx),
    payments: new DrizzlePrivateSaleDealPaymentRepository(tx),
  });
  const claims: IProviderEventClaim = {
    claim: async (tx, eventId) =>
      (await tryClaimProcessedStripeEvent(tx, eventId, PAYMENT_WEBHOOK_EVENT_SOURCE)).claimed,
  };
  const queries = new DrizzlePrivateSaleDealQueryRepository(db);
  const settlement = new DealPaymentSettlementService({
    transactionRunner: input.transactionRunner,
    scopeForTx,
    transitions,
    claims,
    unappliedMoney: input.unappliedMoney,
    payouts,
    serverConversions: input.serverConversions ?? null,
    receipt: new DealReceiptNotifier({
      payments,
      deals,
      works: queries,
      dispatcher: input.notificationDispatcher ?? null,
    }),
  });
  const gateway = new StripeDealCheckoutGateway(input.stripeClientFactory);
  const invoices = new DealInvoiceService({
    transitions,
    transactionRunner: input.transactionRunner,
    scopeForTx: (tx) => ({
      ...transitionScopeForTx(tx),
      finance: new DrizzlePrivateSaleDealFinanceStore(tx),
    }),
    issuer: input.invoiceIssuer ?? null,
  });
  const dealPayments = new DealPaymentService({
    deals,
    payments,
    clearance,
    tiers: input.tiers,
    gateway,
    stripeCustomers: input.stripeCustomers,
    users: input.users,
    events,
    webOrigin: env.WEB_ORIGIN,
  });
  const reversal = new DealReversalService({
    deals,
    payments,
    payouts,
    refunds: input.stripePayments,
    checkout: gateway,
    settlement,
    transitions,
    transactionRunner: input.transactionRunner,
    scopeForTx,
    refundWatch: input.refundWatch ?? null,
  });
  const transfers = new DealTransferService({ deals, payments, checkout: gateway, settlement });
  const parties = new DealPartyResolver({
    memberships: input.memberships,
    users: input.users,
  });
  const enquiries = new DrizzleMarketingEnquiryRepository(db);

  const deskQueries = new PrivateSaleDealQueryService({
    deals,
    queries,
    payments,
    payouts,
    transitions,
    invoices,
    clearance,
    policy,
    enquiries,
    names: new UserRepositoryActorNames(input.users),
    register: new DrizzleArtworkRegisterRepository(db),
    artworkPresenter: new DealArtworkPresenter({
      register: new DrizzleArtworkRegisterRepository(db),
      places: new DrizzleOpenLotPlaceReader(db),
      media: input.media,
    }),
    links: input.lockLinks,
    settlement: new DealSettlementFollowUpPresenter({
      register: new DrizzleArtworkRegisterRepository(db),
      lockLinks: input.lockLinks,
    }),
  });
  const deskCommands = new PrivateSaleDealCommandService({
    deals,
    payments,
    transitions,
    invoices,
    reversal,
    transfers,
    policy,
    parties,
    events,
    records: deskQueries,
  });

  return {
    policy,
    transitions,
    invoices,
    payments: dealPayments,
    reversal,
    payoutSettlement: new DealPayoutSettlementService({ payouts, transitions }),
    webhooks: { settlement, payments },
    desk: new PrivateSaleDealDesk(
      deskQueries,
      deskCommands,
      new DealArtworkService({
        deals,
        artworks: new DrizzleArtworkRegisterRepository(db),
        transactionRunner: input.transactionRunner,
        scopeForTx: transitionScopeForTx,
        lockLinks: input.lockLinks,
        records: deskQueries,
      }),
      new DealMarkSoldService({
        deals,
        artworks: new DrizzleArtworkRegisterRepository(db),
        transactionRunner: input.transactionRunner,
        scopeForTx: transitionScopeForTx,
        lockLinks: input.lockLinks,
        records: deskQueries,
      }),
    ),
    settlementFollowUps: new DealSettlementFollowUpService({
      queries,
      transactionRunner: input.transactionRunner,
      eventsForTx: (tx) => events.withTx(tx),
      raised: new DrizzleDealSettlementFollowUpMarker(),
    }),
    conversion: new EnquiryConversionService({
      enquiries,
      works: new DrizzleDealWorkStore(db),
      openDeals: queries,
      dealsForTx: (tx) => new DrizzlePrivateSaleDealRepository(tx),
      artworks: new DrizzleArtworkRegisterRepository(db),
      lockLinks: input.lockLinks,
      registerForTx,
      parties,
      policy,
      transactionRunner: input.transactionRunner,
      events,
    }),
    parties: new PrivateSaleDealPartyService({
      deals,
      queries,
      clearance,
      policy,
      memberships: input.memberships,
      payments: dealPayments,
      paymentReader: payments,
      payouts,
      events,
    }),
  };
}
