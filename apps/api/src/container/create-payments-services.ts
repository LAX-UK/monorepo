import type { Database } from "@auction/db";
import type { IStalePaymentMaintenance } from "@auction/finance-cron-app";
import {
  HeldInvoiceCheckouts,
  type IInvoiceRecipients,
  InvoiceDueDateExtender,
  InvoiceRaiser,
  InvoiceRecipients,
  StalePaymentStore,
  StripeCheckoutCloser,
  createSellerTermsAtRaise,
} from "@auction/finance-runtime";
import {
  DrizzleBidActorEligibilityReader,
  DrizzleBidCeilingReader,
  DrizzleBidInvoiceRepository,
  DrizzleBuyerInvoiceReader,
  DrizzleCommissionVatSettingReader,
  DrizzleInvoiceRefusalRecorder,
  DrizzleLotFulfilmentRepository,
  DrizzlePaymentCheckoutSessionRepository,
  DrizzlePaymentDomainEventsRepository,
  DrizzlePaymentTransferReferenceRepository,
  DrizzlePrivateSaleDealRepository,
  DrizzleSellerTermsFactsReader,
  DrizzleStalePaymentCanceller,
  DrizzleStripeRefundWatchRepository,
  DrizzleUnappliedMoneyReader,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { NoOpErrorReporter } from "../infrastructure/no-op-error.reporter.js";
import { SentryErrorReporter } from "../infrastructure/sentry-error.reporter.js";
import { createBaseLogger } from "../lib/logger.js";
import { recordMoneyPathEvent } from "../middleware/metrics.js";
import { NoOpAccountingProvider } from "../services/accounting/no-op-accounting.provider.js";
import { XeroAccountingProvider } from "../services/accounting/xero-accounting.provider.js";
import { XeroPaymentRecorder } from "../services/accounting/xero-payment-recorder.js";
import { XeroPayoutBillWriter } from "../services/accounting/xero-payout-bill.writer.js";
import { AdminMetricsService } from "../services/admin-metrics.service.js";
import { AmlSettlementCompliancePolicy } from "../services/aml/settlement-compliance.policy.js";
import type { DisputeAllocationService } from "../services/disputes/dispute-allocation.service.js";
import type { IErrorReporter } from "../services/interfaces/error-handling.js";
import type { IInvoiceAccountingProvider } from "../services/interfaces/invoice-accounting.js";
import type {
  IPaymentAdminService,
  IPaymentBuyerService,
  IPaymentMaintenanceService,
} from "../services/interfaces/payment-service.js";
import { LotFulfilmentService } from "../services/lot-fulfilment.service.js";
import { LotFulfilmentBuyerNotifier } from "../services/lot-fulfilment/lot-fulfilment-buyer-notifier.js";
import { LotInvoiceInitiationService } from "../services/lot-invoice-initiation.service.js";
import { PaymentService } from "../services/payment.service.js";
import { BankTransferCheckoutRail } from "../services/payment/bank-transfer-checkout.rail.js";
import { BooksBuyerInvoiceCopies } from "../services/payment/buyer-invoice-copies.js";
import { CardCheckoutRail } from "../services/payment/card-checkout.rail.js";
import { LateCaptureGate } from "../services/payment/late-capture-gate.js";
import { LegalEntityBuyerPaymentAuthority } from "../services/payment/legal-entity-buyer-payment-authority.js";
import { PaymentCaptureService } from "../services/payment/payment-capture.service.js";
import {
  type IPaymentCaptureGate,
  type IPaymentEligibilityGate,
  createPaymentEligibilityGate,
  paymentsAreLive,
} from "../services/payment/payment-eligibility.gate.js";
import {
  PaymentTierPolicy,
  parsePaymentTierLimits,
} from "../services/payment/payment-tier.policy.js";
import { StripeCheckoutService } from "../services/payment/stripe-checkout.service.js";
import {
  type IUnappliedMoneyHandling,
  UnappliedMoneyHandlingService,
} from "../services/payment/unapplied-money-handling.service.js";
import { UnappliedMoneyRecorder } from "../services/payment/unapplied-money.recorder.js";
import { StripePaymentWebhookService } from "../services/stripe-payment-webhook.service.js";
import { StripeRefundReconcileService } from "../services/stripe-webhook/stripe-refund-reconcile.service.js";
import { UnappliedMoneyRefundHandler } from "../services/stripe-webhook/unapplied-money-refund.handler.js";
import { StripeCashBalanceGateway } from "../services/stripe/cash-balance-gateway.js";
import { StripeRefundSourceGuard } from "../services/stripe/refund-source-guard.js";
import {
  type IChargeRefundsReader,
  StripeChargeRefunds,
} from "../services/stripe/stripe-charge-refunds.js";
import { CheckoutSessionLifecycle } from "../services/stripe/stripe-checkout-session-lifecycle.js";
import { StripeCustomerGateway } from "../services/stripe/stripe-customer.gateway.js";
import { StripePaymentGateway } from "../services/stripe/stripe-payment-gateway.js";
import { XeroOAuthService } from "../services/xero-oauth.service.js";
import type { ContainerCatalogServices } from "./create-catalog-services.js";
import type { ContainerComplianceMedia } from "./create-compliance-media.js";
import { createDealLockLinks } from "./create-deal-lock-links.js";
import {
  createDisputeAllocationService,
  createDisputeCaseRecorder,
} from "./create-dispute-services.js";
import type { ContainerInfra } from "./create-infra.js";
import {
  type PaymentGroupServices,
  createPaymentGroupServices,
} from "./create-payment-group-services.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import {
  type PrivateSaleDealServices,
  createPrivateSaleDealServices,
} from "./create-private-sale-deal-services.js";
import type { ContainerRepositories } from "./create-repositories.js";
import { createStalePaymentExpiry } from "./create-stale-payment-expiry.js";

export type ContainerPaymentsServices = {
  errorReporter: IErrorReporter;
  accountingProvider: IInvoiceAccountingProvider;
  xeroPayoutBillWriter: XeroPayoutBillWriter | null;
  stripePaymentGateway: StripePaymentGateway;
  xeroPaymentRecorder: XeroPaymentRecorder | null;
  lotFulfilmentRepository: DrizzleLotFulfilmentRepository;
  lotFulfilmentService: LotFulfilmentService;
  paymentCaptureService: PaymentCaptureService;
  stripeCheckoutService: StripeCheckoutService | null;
  paymentBuyerService: IPaymentBuyerService;
  paymentAdminService: IPaymentAdminService;
  paymentMaintenanceService: IPaymentMaintenanceService;
  /** Expires unpaid invoices only once Stripe confirms no money can still reach them. */
  stalePaymentMaintenance: IStalePaymentMaintenance;
  /** The account checks both ways of paying share (closed organisations, unverified buyers). */
  paymentEligibility: IPaymentEligibilityGate & IPaymentCaptureGate;
  invoiceRecipients: IInvoiceRecipients;
  /** Finance closing an unapplied-money task by hand. */
  unappliedMoneyHandling: IUnappliedMoneyHandling;
  lotInvoiceInitiationService: LotInvoiceInitiationService;
  /** The stored invoices and the one way they are priced and raised. */
  bidInvoices: DrizzleBidInvoiceRepository;
  invoiceRaiser: InvoiceRaiser;
  stripePaymentWebhookService: StripePaymentWebhookService | null;
  /** Re-reads refunds Stripe had not finished and settles them; null where Stripe is not set up. */
  stripeRefundReconcile: StripeRefundReconcileService | null;
  /** Stripe's refunds for a charge, the one reader every refund path shares. */
  chargeRefunds: IChargeRefundsReader;
  xeroOAuthService: XeroOAuthService | null;
  adminMetricsService: AdminMetricsService;
  /** "Pay several": one checkout for several invoices of an account. */
  paymentGroupCheckout: PaymentGroupServices["checkout"];
  paymentGroupGateway: PaymentGroupServices["gateway"];
  /** Staff refunding a combined payment's courier charge on its own. */
  paymentGroupDeliveryRefunds: PaymentGroupServices["deliveryRefunds"];
  privateSaleDeals: PrivateSaleDealServices;
  /** Allocates a dispute across the invoices it falls on, moving each seller's payout. */
  disputeAllocationService: DisputeAllocationService;
  paymentTierPolicy: PaymentTierPolicy;
  settlementCompliancePolicy: AmlSettlementCompliancePolicy;
};

export type CreatePaymentsServicesInput = {
  env: Env;
  db: Database;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  platform: ContainerPlatformServices;
  complianceMedia: ContainerComplianceMedia;
  catalog: ContainerCatalogServices;
};

export function createPaymentsServices(
  input: CreatePaymentsServicesInput,
): ContainerPaymentsServices {
  const { env, db, infra, repos, platform, complianceMedia, catalog } = input;
  const { redis, stripeClientFactory } = infra;
  const checkoutSessions = new DrizzlePaymentCheckoutSessionRepository(db);
  const {
    legalEntityRepository,
    xeroConnRepo,
    paymentExtRepo,
    payoutRepository,
    paymentRepo,
    lotRepo,
    userRepo,
    legalEntityNotificationRecipients,
    saleRepo,
    addressRepo,
    amlHoldStore,
    repoFactory,
  } = repos;
  const {
    invoiceAddressingService,
    domainEventSink,
    notificationDispatcher,
    notificationFactory,
    payoutAdjustmentService,
    paymentRefundReconcileService,
    notificationOutboxService,
  } = platform;
  const {
    marketingEventService,
    serverConversions,
    mediaUrlResolver,
    catalogueMediaUrlResolver,
    sourceOfFundsService,
  } = complianceMedia;
  const { itemSubmissionAdminApi } = catalog;

  const errorReporter: IErrorReporter = env.SENTRY_DSN_API
    ? new SentryErrorReporter()
    : new NoOpErrorReporter();

  const xeroEnvEnabled = Boolean(
    env.XERO_CLIENT_ID && env.XERO_CLIENT_SECRET && env.XERO_REDIRECT_URI,
  );

  const sellerTermsAtRaise = createSellerTermsAtRaise({
    facts: new DrizzleSellerTermsFactsReader(db),
    vatSetting: new DrizzleCommissionVatSettingReader(db),
    legalEntities: legalEntityRepository,
  });

  const paymentTierPolicy = new PaymentTierPolicy(parsePaymentTierLimits(env));

  const accountingProvider: IInvoiceAccountingProvider = xeroEnvEnabled
    ? new XeroAccountingProvider(
        {
          XERO_CLIENT_ID: env.XERO_CLIENT_ID,
          XERO_CLIENT_SECRET: env.XERO_CLIENT_SECRET,
          XERO_REDIRECT_URI: env.XERO_REDIRECT_URI,
          XERO_DEFAULT_REVENUE_ACCOUNT_CODE: env.XERO_DEFAULT_REVENUE_ACCOUNT_CODE,
          XERO_DEFAULT_TAX_TYPE: env.XERO_DEFAULT_TAX_TYPE,
          XERO_USE_LEGAL_ENTITY_CONTACT: env.XERO_USE_LEGAL_ENTITY_CONTACT,
          XERO_API_WRITES_DISABLED: env.XERO_API_WRITES_DISABLED,
        },
        xeroConnRepo,
        paymentExtRepo,
        legalEntityRepository,
        invoiceAddressingService,
        errorReporter,
        redis,
        new DrizzleBidInvoiceRepository(db),
      )
    : new NoOpAccountingProvider();

  const xeroPayoutBillWriter: XeroPayoutBillWriter | null = xeroEnvEnabled
    ? new XeroPayoutBillWriter(
        {
          XERO_CLIENT_ID: env.XERO_CLIENT_ID,
          XERO_CLIENT_SECRET: env.XERO_CLIENT_SECRET,
          XERO_REDIRECT_URI: env.XERO_REDIRECT_URI,
          XERO_DEFAULT_TAX_TYPE: env.XERO_DEFAULT_TAX_TYPE,
          XERO_PAYOUT_BILL_ACCOUNT_CODE: env.XERO_PAYOUT_BILL_ACCOUNT_CODE,
          XERO_API_WRITES_DISABLED: env.XERO_API_WRITES_DISABLED,
        },
        xeroConnRepo,
        payoutRepository,
        legalEntityRepository,
        errorReporter,
        redis,
      )
    : null;

  const stripePaymentGateway = new StripePaymentGateway(
    env,
    stripeClientFactory,
    checkoutSessions,
    new StripeRefundSourceGuard(stripeClientFactory),
  );

  const xeroPaymentRecorder = xeroEnvEnabled
    ? new XeroPaymentRecorder(
        {
          XERO_CLIENT_ID: env.XERO_CLIENT_ID,
          XERO_CLIENT_SECRET: env.XERO_CLIENT_SECRET,
          XERO_REDIRECT_URI: env.XERO_REDIRECT_URI,
          XERO_PAYMENT_BANK_ACCOUNT_CODE: env.XERO_PAYMENT_BANK_ACCOUNT_CODE,
          XERO_API_WRITES_DISABLED: env.XERO_API_WRITES_DISABLED,
        },
        xeroConnRepo,
        paymentExtRepo,
        errorReporter,
        redis,
      )
    : null;

  const lotFulfilmentRepository = new DrizzleLotFulfilmentRepository(db);

  const buyerPaymentAuthority = new LegalEntityBuyerPaymentAuthority(legalEntityRepository);
  const lotFulfilmentService = new LotFulfilmentService(
    lotRepo,
    lotFulfilmentRepository,
    new LotFulfilmentBuyerNotifier(lotRepo, saleRepo, notificationDispatcher, notificationFactory),
    buyerPaymentAuthority,
  );

  const unappliedMoneyReader = new DrizzleUnappliedMoneyReader(db);
  const unappliedMoney = new UnappliedMoneyRecorder(unappliedMoneyReader, domainEventSink, {
    record: recordMoneyPathEvent,
  });
  const checkoutSessionLifecycle = new CheckoutSessionLifecycle(
    stripePaymentGateway,
    checkoutSessions,
    errorReporter,
    recordMoneyPathEvent,
    async (money) => {
      await platform.transactionRunner.runInTransaction((tx) =>
        unappliedMoney.record(tx, money, null),
      );
    },
  );
  const paymentCaptureService = new PaymentCaptureService(
    platform.transactionRunner,
    paymentRepo,
    lotRepo,
    userRepo,
    domainEventSink,
    notificationDispatcher,
    notificationFactory,
    legalEntityNotificationRecipients,
    {
      ensureAwaitingPayment: (lotId, paymentId, addressSnapshot) =>
        lotFulfilmentService.ensureAwaitingPayment(lotId, paymentId, addressSnapshot),
      onPaymentCaptured: (lotId, paymentId) =>
        lotFulfilmentService.onPaymentCaptured(lotId, paymentId),
    },
    xeroPaymentRecorder,
    stripePaymentGateway,
    unappliedMoney,
    checkoutSessionLifecycle,
    errorReporter,
    serverConversions,
  );
  const stripeCustomerGateway = new StripeCustomerGateway(
    env,
    legalEntityRepository,
    stripeClientFactory,
  );

  const stripeCheckoutService = stripePaymentGateway.isConfigured()
    ? new StripeCheckoutService([
        // The stable resolver keeps the hero image's URL the same all day, so repeating a Pay
        // reproduces the checkout's parameters and gets the same session back.
        new CardCheckoutRail(
          env,
          stripePaymentGateway,
          checkoutSessionLifecycle,
          paymentRepo,
          catalogueMediaUrlResolver,
        ),
        new BankTransferCheckoutRail(
          env,
          stripePaymentGateway,
          checkoutSessionLifecycle,
          stripeCustomerGateway,
          paymentRepo,
          catalogueMediaUrlResolver,
        ),
      ])
    : null;

  const settlementCompliancePolicy = new AmlSettlementCompliancePolicy(
    amlHoldStore,
    sourceOfFundsService,
  );
  const paymentDomainEventsRepository = new DrizzlePaymentDomainEventsRepository(db, {
    publish: (conn, event) => domainEventSink.withTx(conn).publish(event),
  });
  // The payment-due notice and reminders go to the winner and the account's payers.
  const invoiceRecipients = new InvoiceRecipients(legalEntityNotificationRecipients);
  // Personal buyers must be verified to pay. Wherever payments are live (production build or
  // deployment, or a live Stripe key) a missing identity provider holds them (nobody can be
  // verified) rather than letting them pay unchecked.
  const paymentEligibility = createPaymentEligibilityGate({
    accounts: legalEntityRepository,
    identity: complianceMedia.kycService.isConfigured()
      ? new DrizzleBidActorEligibilityReader(db)
      : null,
    env,
    amlHolds: amlHoldStore,
  });
  // A held invoice keeps no open checkout: closed when the hold is seen, and swept with expiry.
  const staleCanceller = new DrizzleStalePaymentCanceller(db);
  const heldCheckouts = new HeldInvoiceCheckouts({
    payments: new StalePaymentStore(
      paymentRepo,
      checkoutSessions,
      staleCanceller,
      platform.transactionRunner,
    ),
    provider: new StripeCheckoutCloser(stripeClientFactory, {
      stripeExpected: env.NODE_ENV === "production",
    }),
    eligibility: paymentEligibility,
    listUnpaidWithCheckout: (limit: number) => staleCanceller.listUnpaidWithCheckout(limit),
    listOpenGroupsWithCheckout: (limit: number) => staleCanceller.listOpenGroupsWithCheckout(limit),
  });
  const bidInvoiceRepo = repos.bidInvoiceRepository;
  // Refunds Stripe has not finished are watched until final; every refund path reads the charge's
  // refunds through this one reader, so the unfinished ones are always watched.
  const refundWatch = new DrizzleStripeRefundWatchRepository(db);
  const chargeRefunds = new StripeChargeRefunds(stripeClientFactory, refundWatch);
  const paymentService = new PaymentService(
    lotRepo,
    paymentRepo,
    notificationDispatcher,
    notificationFactory,
    userRepo,
    accountingProvider,
    paymentTierPolicy,
    legalEntityRepository,
    platform.transactionRunner,
    domainEventSink,
    stripePaymentGateway,
    mediaUrlResolver,
    {
      ensureAwaitingPayment: (lotId, paymentId, addressSnapshot) =>
        lotFulfilmentService.ensureAwaitingPayment(lotId, paymentId, addressSnapshot),
      onPaymentCaptured: (lotId, paymentId) =>
        lotFulfilmentService.onPaymentCaptured(lotId, paymentId),
    },
    saleRepo,
    marketingEventService,
    sellerTermsAtRaise,
    paymentCaptureService,
    stripeCheckoutService,
    payoutAdjustmentService,
    paymentRefundReconcileService,
    xeroPaymentRecorder,
    addressRepo,
    settlementCompliancePolicy,
    env.XERO_INVOICE_BLOCKING,
    paymentDomainEventsRepository,
    buyerPaymentAuthority,
    errorReporter,
    paymentEligibility,
    invoiceRecipients,
    heldCheckouts,
    bidInvoiceRepo,
    new InvoiceDueDateExtender(bidInvoiceRepo),
    repos.paymentRefundRepository,
    refundWatch,
    new BooksBuyerInvoiceCopies({ invoices: new DrizzleBuyerInvoiceReader(db), errorReporter }),
  );

  const invoiceRaiser = new InvoiceRaiser({ invoices: bidInvoiceRepo, sales: saleRepo });
  const lotInvoiceInitiationService = new LotInvoiceInitiationService(
    lotRepo,
    invoiceRaiser,
    paymentRepo,
    settlementCompliancePolicy,
    paymentTierPolicy,
    sellerTermsAtRaise,
    accountingProvider,
    notificationOutboxService,
    notificationFactory,
    domainEventSink,
    {
      ensureAwaitingPayment: (lotId, paymentId, addressSnapshot) =>
        lotFulfilmentService.ensureAwaitingPayment(lotId, paymentId, addressSnapshot),
      onPaymentCaptured: (lotId, paymentId) =>
        lotFulfilmentService.onPaymentCaptured(lotId, paymentId),
    },
    legalEntityRepository,
    userRepo,
    invoiceRecipients,
    new DrizzleBidCeilingReader(db),
    new DrizzleInvoiceRefusalRecorder(db, "apps/api"),
    { record: recordMoneyPathEvent },
    createBaseLogger(env).child({ component: "lot_invoice" }),
  );

  const stalePaymentMaintenance = createStalePaymentExpiry({
    payments: paymentRepo,
    checkoutSessions,
    canceller: staleCanceller,
    stripeExpected: env.NODE_ENV === "production",
    transactionRunner: platform.transactionRunner,
    stripeClientFactory,
    paymentCapture: paymentCaptureService,
    lateCaptureGate: new LateCaptureGate(paymentRepo, paymentEligibility, domainEventSink),
    unappliedMoney,
    events: domainEventSink,
    heldCheckouts,
  });
  const paymentGroups = createPaymentGroupServices({
    db,
    env,
    stripeClientFactory,
    chargeRefunds,
    transactionRunner: platform.transactionRunner,
    payments: paymentRepo,
    paymentRefunds: repos.paymentRefundRepository,
    payouts: payoutRepository,
    payoutAdjustments: payoutAdjustmentService,
    capture: paymentCaptureService,
    events: domainEventSink,
    notificationDispatcher,
    users: userRepo,
    lots: lotRepo,
    accounting: accountingProvider,
    stripePayments: stripePaymentGateway,
    stripeCustomers: stripeCustomerGateway,
    unappliedMoney,
    eligibility: paymentEligibility,
    errorReporter,
  });

  const privateSaleDeals = createPrivateSaleDealServices({
    db,
    env,
    stripeClientFactory,
    transactionRunner: platform.transactionRunner,
    events: domainEventSink,
    tiers: paymentTierPolicy,
    stripePayments: stripePaymentGateway,
    stripeCustomers: stripeCustomerGateway,
    users: userRepo,
    memberships: repos.legalEntityRepository,
    kyc: repos.kycRepository,
    amlHolds: amlHoldStore,
    screenings: repos.amlScreeningRepository,
    sourceOfFunds: repos.sourceOfFundsRepository,
    notificationDispatcher,
    unappliedMoney,
    lockLinks: createDealLockLinks({ db, env }),
    media: complianceMedia.mediaUrlResolver,
    refundWatch,
    serverConversions,
  });

  const stripePaymentWebhookService: StripePaymentWebhookService | null =
    env.STRIPE_SECRET_KEY && env.STRIPE_PAYMENTS_WEBHOOK_SECRET
      ? new StripePaymentWebhookService(
          platform.transactionRunner,
          repos.paymentWebhookLookupReader,
          paymentRepo,
          payoutRepository,
          payoutAdjustmentService,
          paymentCaptureService,
          domainEventSink,
          createDisputeCaseRecorder({
            db,
            transactionRunner: platform.transactionRunner,
            payoutAdjustments: payoutAdjustmentService,
            events: domainEventSink,
            stripeClientFactory,
          }),
          paymentGroups.webhooks,
          privateSaleDeals.webhooks,
          unappliedMoney,
          new UnappliedMoneyRefundHandler({
            transactionRunner: platform.transactionRunner,
            reader: unappliedMoneyReader,
            paymentRefunds: repos.paymentRefundRepository,
            recorder: unappliedMoney,
            chargeRefunds,
          }),
          paymentEligibility,
          repos.paymentRefundRepository,
          errorReporter,
          {
            cashBalance: new StripeCashBalanceGateway(stripeClientFactory),
            references: new DrizzlePaymentTransferReferenceRepository(db),
            groups: paymentGroups.webhooks.groups,
            deals: new DrizzlePrivateSaleDealRepository(db),
          },
          chargeRefunds,
          // Wherever payments are live, money is never captured without the account check.
          { paymentEligibilityRequired: paymentsAreLive(env) },
        )
      : null;

  const stripeRefundReconcile = stripePaymentWebhookService
    ? new StripeRefundReconcileService({
        watch: refundWatch,
        refunds: chargeRefunds,
        settleCharge: (event, charge) =>
          stripePaymentWebhookService.handleChargeRefunded(event, charge),
        completeStaffRefund: (context, refund) =>
          paymentService.completeDeferredStaffRefund(context, refund),
        log: console,
      })
    : null;

  const xeroOAuthService = xeroEnvEnabled ? new XeroOAuthService(redis, env, xeroConnRepo) : null;

  const adminMetricsService = new AdminMetricsService(
    repoFactory,
    redis,
    itemSubmissionAdminApi,
    paymentService,
  );

  return {
    errorReporter,
    bidInvoices: bidInvoiceRepo,
    invoiceRaiser,
    accountingProvider,
    xeroPayoutBillWriter,
    stripePaymentGateway,
    xeroPaymentRecorder,
    lotFulfilmentRepository,
    lotFulfilmentService,
    paymentCaptureService,
    stripeCheckoutService,
    paymentBuyerService: paymentService,
    paymentAdminService: paymentService,
    paymentMaintenanceService: paymentService,
    stalePaymentMaintenance,
    unappliedMoneyHandling: new UnappliedMoneyHandlingService({
      reader: unappliedMoneyReader,
      payments: paymentRepo,
      recorder: unappliedMoney,
      transactionRunner: platform.transactionRunner,
    }),
    lotInvoiceInitiationService,
    stripePaymentWebhookService,
    stripeRefundReconcile,
    chargeRefunds,
    xeroOAuthService,
    adminMetricsService,
    paymentGroupCheckout: paymentGroups.checkout,
    paymentGroupGateway: paymentGroups.gateway,
    paymentGroupDeliveryRefunds: paymentGroups.deliveryRefunds,
    privateSaleDeals,
    disputeAllocationService: createDisputeAllocationService({
      db,
      transactionRunner: platform.transactionRunner,
      payoutAdjustments: payoutAdjustmentService,
      events: domainEventSink,
      charges: chargeRefunds,
    }),
    paymentTierPolicy,
    settlementCompliancePolicy,
    paymentEligibility,
    invoiceRecipients,
  };
}
