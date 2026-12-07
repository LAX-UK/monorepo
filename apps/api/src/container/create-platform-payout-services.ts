import type { Database } from "@auction/db";
import {
  PayoutSendService,
  PayoutTransferConfirmation,
  UnappliedMoneyPayoutSendAlerts,
} from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzlePayoutSendRepository,
  DrizzlePrivateSaleDealPayoutStore,
  DrizzleStaffLotSellerProceedsReader,
  DrizzleUnappliedMoneyReader,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { createBaseLogger } from "../lib/logger.js";
import { recordMoneyPathEvent } from "../middleware/metrics.js";
import type {
  IPayoutAdminService,
  IPayoutMaintenanceService,
  IPayoutSellerService,
  IPayoutService,
  IPayoutSettlementService,
} from "../services/interfaces/payout.js";
import type { IStripeConnectService } from "../services/interfaces/stripe-connect.js";
import type { InvoiceAddressingService } from "../services/invoice-addressing.js";
import type { NotificationDispatcher } from "../services/notification.dispatcher.js";
import { OrganisationTeamNotifier } from "../services/organisation-team/organisation-team.notifier.js";
import { PaymentRefundReconcileService } from "../services/payment/payment-refund-reconcile.service.js";
import { UnappliedMoneyRecorder } from "../services/payment/unapplied-money.recorder.js";
import { PayoutService } from "../services/payout.service.js";
import { apiDomainEventSinkPort } from "../services/payout/finance-payout-bridge.js";
import { PayoutAdjustmentService } from "../services/payout/payout-adjustment.service.js";
import { PayoutProblemNotifier } from "../services/payout/payout-problem-notifier.js";
import { PayoutReversalAlerts } from "../services/payout/payout-reversal-alerts.js";
import { ConnectBankChangeHandler } from "../services/stripe/connect/connect-bank-change.handler.js";
import { ConnectPayoutFailedHandler } from "../services/stripe/connect/connect-payout-failed.handler.js";
import { StripeConnectFacade } from "../services/stripe/stripe-connect.facade.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPlatformCore } from "./create-platform-core.js";
import type { ContainerRepositories } from "./create-repositories.js";

export type ContainerPlatformPayoutServices = {
  payoutAdjustmentService: PayoutAdjustmentService;
  payoutService: IPayoutService;
  payoutSellerService: IPayoutSellerService;
  payoutAdminService: IPayoutAdminService;
  payoutSettlementService: IPayoutSettlementService;
  payoutMaintenanceService: IPayoutMaintenanceService;
  stripeConnectService: IStripeConnectService;
  /** Pays a payout through Stripe, one transfer per sale line. */
  payoutSender: PayoutSendService;
  paymentRefundReconcileService: PaymentRefundReconcileService;
  invoiceAddressingService: InvoiceAddressingService;
};

export type CreatePlatformPayoutServicesInput = {
  env: Env;
  db: Database;
  /** In-app notices: the payout bank account changed, and a payout that ran into a problem. */
  notificationDispatcher: Pick<NotificationDispatcher, "dispatch">;
  /** The shared bill-to resolver, built once; the payment-due email reads it too. */
  invoiceAddressingService: InvoiceAddressingService;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  core: ContainerPlatformCore;
};

export function createPlatformPayoutServices(
  input: CreatePlatformPayoutServicesInput,
): ContainerPlatformPayoutServices {
  const { env, infra, repos, core } = input;
  const { stripeClientFactory, redis } = infra;
  const {
    payoutRepository,
    paymentRepo,
    paymentRefundReconcileRepository,
    connectTransferRepository,
  } = repos;
  const { domainEventSink } = core;

  const unappliedMoney = new UnappliedMoneyRecorder(
    new DrizzleUnappliedMoneyReader(input.db),
    domainEventSink,
    { record: recordMoneyPathEvent },
  );
  const payoutAdjustmentService = new PayoutAdjustmentService(
    core.transactionRunner,
    payoutRepository,
  );
  const payoutServiceInstance = new PayoutService(
    payoutRepository,
    core.transactionRunner,
    domainEventSink,
    payoutAdjustmentService,
    undefined,
    undefined,
    new PayoutProblemNotifier(
      repos.legalEntityNotificationRecipients,
      input.notificationDispatcher,
      core.notificationFactory,
    ),
    new DrizzlePrivateSaleDealPayoutStore(input.db),
    undefined,
    new DrizzleStaffLotSellerProceedsReader(input.db),
    undefined,
    new PayoutReversalAlerts(createBaseLogger(env), core.transactionRunner, unappliedMoney),
  );
  const payoutService: IPayoutService = payoutServiceInstance;
  const payoutSellerService: IPayoutSellerService = payoutServiceInstance;
  const payoutAdminService: IPayoutAdminService = payoutServiceInstance;
  const payoutSettlementService: IPayoutSettlementService = payoutServiceInstance;
  const payoutMaintenanceService: IPayoutMaintenanceService = payoutServiceInstance;
  const payoutEvents = apiDomainEventSinkPort(domainEventSink);
  const sendRepoForTx = (tx: Database) => new DrizzlePayoutSendRepository(tx);
  const payoutRepoForTx = (tx: Database) => new DrizzlePayoutRepository(tx);
  const transferConfirmation = payoutEvents
    ? new PayoutTransferConfirmation({
        runner: core.transactionRunner,
        payoutRepoForTx,
        sendRepoForTx,
        events: payoutEvents,
        alerts: new UnappliedMoneyPayoutSendAlerts(core.transactionRunner, unappliedMoney),
      })
    : undefined;
  const stripeConnectService: IStripeConnectService = new StripeConnectFacade(
    env,
    core.transactionRunner,
    payoutService,
    connectTransferRepository,
    repos.legalEntityConnectRepository,
    stripeClientFactory,
    payoutRepository,
    domainEventSink,
    redis,
    new ConnectBankChangeHandler({
      transactionRunner: core.transactionRunner,
      accounts: repos.legalEntityConnectRepository,
      events: domainEventSink,
      notifier: new OrganisationTeamNotifier({
        dispatcher: input.notificationDispatcher,
        recipients: repos.legalEntityNotificationRecipients,
        people: {
          nameOf: async (userId) => (await repos.profileRepo.getProfile(userId))?.name ?? null,
        },
      }),
    }),
    transferConfirmation,
    new ConnectPayoutFailedHandler({
      transactionRunner: core.transactionRunner,
      accounts: repos.legalEntityConnectRepository,
      events: domainEventSink,
      unappliedMoney,
    }),
  );
  if (!payoutEvents) throw new Error("payout_events_not_configured");
  const payoutSender = new PayoutSendService({
    log: createBaseLogger(env).child({ component: "payout_send" }),
    runner: core.transactionRunner,
    payoutRepo: payoutRepository,
    payoutRepoForTx,
    sendRepo: new DrizzlePayoutSendRepository(input.db),
    sendRepoForTx,
    connectRepo: connectTransferRepository,
    accountSync: stripeConnectService,
    stripeFactory: stripeClientFactory,
    events: payoutEvents,
    metrics: { record: recordMoneyPathEvent },
  });
  const paymentRefundReconcileService = new PaymentRefundReconcileService(
    core.transactionRunner,
    paymentRepo,
    payoutAdjustmentService,
    domainEventSink,
    paymentRefundReconcileRepository,
    repos.paymentRefundRepository,
  );
  return {
    payoutAdjustmentService,
    payoutService,
    payoutSellerService,
    payoutAdminService,
    payoutSettlementService,
    payoutMaintenanceService,
    stripeConnectService,
    payoutSender,
    paymentRefundReconcileService,
    invoiceAddressingService: input.invoiceAddressingService,
  };
}
