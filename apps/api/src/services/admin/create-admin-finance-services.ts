import type {
  ILegalEntityRepository,
  IPayoutRepository,
  IPayoutSendRepository,
  IUserRepository,
} from "@auction/persistence/interfaces";
import type {
  IPaymentExternalRefRepository,
  IXeroConnectionRepository,
  IXeroWebhookEventRepository,
} from "@auction/persistence/interfaces";
import type { AccountingScope } from "../../container/create-accounting-queue.js";
import type { ContainerBooksConnection } from "../../container/create-books-connection.js";
import type { Env } from "../../env.js";
import { createBooksConnectionAuditFailureAlert } from "../../infrastructure/books-connection-audit-alerts.js";
import { createBaseLogger } from "../../lib/logger.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IAccountingQueueService } from "../interfaces/accounting-queue.js";
import type { AdminFinanceRouteServices } from "../interfaces/admin-routes/admin-finance-routes.js";
import type { IPayoutStatementApplicationService } from "../interfaces/finance-routes/finance-payout-statement.js";
import type { IIdempotencyStore } from "../interfaces/idempotency-store.js";
import type { IPaymentAdminService } from "../interfaces/payment-service.js";
import type { IPayoutAdminService, IPayoutSettlementService } from "../interfaces/payout.js";
import type { IStripeConnectService } from "../interfaces/stripe-connect.js";
import type { IPaymentGroupDeliveryRefunds } from "../payment-group/payment-group-delivery-refund.service.js";
import type { IUnappliedMoneyHandling } from "../payment/unapplied-money-handling.service.js";
import type { XeroOAuthService } from "../xero-oauth.service.js";
import { AdminBlockedPayoutResolutionService } from "./admin-blocked-payout-resolution.service.js";
import { AdminBooksConnectionApplicationService } from "./admin-books-connection-application.service.js";
import { AdminFailedPayoutRetryService } from "./admin-failed-payout-retry.service.js";
import type { AdminPaymentListQueryService } from "./admin-payment-list-query.service.js";
import { AdminPaymentsApplicationService } from "./admin-payments-application.service.js";
import { AdminPayoutApplicationService } from "./admin-payout-application.service.js";
import { AdminPayoutSendNowService, type IPayoutSender } from "./admin-payout-send-now.service.js";
import { AdminStripeConnectApplicationService } from "./admin-stripe-connect-application.service.js";
import { AdminXeroApplicationService } from "./admin-xero-application.service.js";
import { DomainEventBooksConnectionAuditTrail } from "./books-connection-audit-trail.js";

export type CreateAdminFinanceServicesInput = {
  accountingQueue: IAccountingQueueService;
  /** Which company this API's staff app may see; applied to the Books connection status too. */
  accountingScope: AccountingScope;
  booksConnection: ContainerBooksConnection;
  paymentService: IPaymentAdminService;
  unappliedMoneyHandling: IUnappliedMoneyHandling;
  paymentGroupDeliveryRefunds: IPaymentGroupDeliveryRefunds;
  adminPaymentListQueryService: AdminPaymentListQueryService;
  stripeConnectService: IStripeConnectService;
  xeroOAuthService: XeroOAuthService | null;
  xeroConnectionRepository: IXeroConnectionRepository;
  xeroWebhookEventRepository: IXeroWebhookEventRepository;
  paymentExternalRefRepository: IPaymentExternalRefRepository;
  userRepository: IUserRepository;
  payoutService: IPayoutAdminService;
  payoutRepository: Pick<
    IPayoutRepository,
    | "findById"
    | "findByStripeTransferId"
    | "listLines"
    | "hasLinePaidOutsideStripe"
    | "hasLineTransfers"
  >;
  legalEntityRepository: Pick<ILegalEntityRepository, "findById">;
  /** Pays a payout through Stripe, one transfer per sale line. */
  payoutSender: IPayoutSender;
  payoutSendRepository: Pick<
    IPayoutSendRepository,
    "listStripeDisbursements" | "listApprovedLineIds"
  >;
  idempotencyStore: IIdempotencyStore;
  domainEventSink: IDomainEventSink;
  payoutSettlementService: IPayoutSettlementService;
  payoutStatementApplication: IPayoutStatementApplicationService;
  env: Pick<
    Env,
    | "XERO_REDIRECT_URI"
    | "API_PUBLIC_URL"
    | "XERO_WEBHOOK_KEY"
    | "WEB_ORIGIN"
    | "WEB_ORIGINS"
    | "SSR_TRUSTED_ORIGINS"
    | "LOG_LEVEL"
    | "NODE_ENV"
  >;
};

export type AdminFinanceServicesCore = AdminFinanceRouteServices;

export function createAdminFinanceServices(
  input: CreateAdminFinanceServicesInput,
): AdminFinanceServicesCore {
  const booksLog = createBaseLogger(input.env).child({ module: "books-connection" });
  return {
    accountingQueue: input.accountingQueue,
    books: new AdminBooksConnectionApplicationService(
      input.booksConnection.connect,
      input.booksConnection.registry,
      input.userRepository,
      new DomainEventBooksConnectionAuditTrail(input.domainEventSink),
      input.accountingScope.access,
      input.accountingScope.surface,
      createBooksConnectionAuditFailureAlert(booksLog),
      booksLog,
    ),
    payments: new AdminPaymentsApplicationService(
      input.paymentService,
      input.adminPaymentListQueryService,
      input.unappliedMoneyHandling,
      input.paymentGroupDeliveryRefunds,
    ),
    payouts: new AdminPayoutApplicationService(
      input.payoutService,
      input.payoutSettlementService,
      input.payoutStatementApplication,
      new AdminFailedPayoutRetryService(
        input.payoutRepository,
        input.stripeConnectService,
        input.domainEventSink,
        input.payoutSender,
        undefined,
        createBaseLogger(input.env).child({ module: "admin-payout-retry" }),
      ),
      new AdminBlockedPayoutResolutionService(
        input.payoutService,
        input.payoutRepository,
        input.stripeConnectService,
      ),
      new AdminPayoutSendNowService(
        input.payoutRepository,
        input.legalEntityRepository,
        input.payoutSender,
        input.domainEventSink,
        input.idempotencyStore,
        input.userRepository,
        input.payoutSendRepository,
      ),
    ),
    stripeConnect: new AdminStripeConnectApplicationService(
      input.stripeConnectService,
      input.env.WEB_ORIGIN,
      input.domainEventSink,
    ),
    xero: new AdminXeroApplicationService(
      input.xeroOAuthService,
      input.env.XERO_REDIRECT_URI,
      input.xeroConnectionRepository,
      input.xeroWebhookEventRepository,
      input.paymentExternalRefRepository,
      input.userRepository,
      input.env,
      createBaseLogger(input.env).child({ module: "admin-xero" }),
    ),
  };
}
