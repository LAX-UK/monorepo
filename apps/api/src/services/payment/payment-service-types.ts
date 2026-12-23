import type {
  IHeldInvoiceCheckouts,
  IInvoiceRecipients,
  ISellerTermsAtRaise,
  InvoiceDueDateExtender,
  InvoiceRaiser,
} from "@auction/finance-runtime";
import type {
  IBidInvoiceReader,
  IPaymentRefundLedger,
  IStripeRefundWatchRepository,
} from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ILotFulfilmentPaymentHook } from "@auction/persistence/interfaces";
import type { IPaymentWriteRepository } from "@auction/persistence/interfaces";
import type { IAddressRepository } from "@auction/persistence/interfaces";
import type {
  ILotRepository,
  ISaleRepository,
  IUserRepository,
} from "@auction/persistence/interfaces";
import type { IXeroPaymentRecorder } from "../accounting/xero-payment-recorder.js";
import type { ISettlementCompliancePolicy } from "../aml/settlement-compliance.policy.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { IBuyerPaymentAuthority } from "../interfaces/buyer-payment-authority.js";
import type { IStripeCheckoutService } from "../interfaces/checkout-rail.js";
import type { IInvoiceAccountingProvider } from "../interfaces/invoice-accounting.js";
import type { IPaymentCaptureService } from "../interfaces/payment-capture.js";
import type { IPayoutAdjustmentService } from "../interfaces/payout-adjustment.js";
import type { MediaUrlResolver } from "../media-url-resolver.js";
import type { NotificationDispatcher } from "../notification.dispatcher.js";
import type { NotificationFactory } from "../notification.factory.js";
import type { IStripePaymentGateway } from "../stripe/stripe-payment-gateway.js";
import type { IBuyerInvoiceCopies } from "./buyer-invoice-copies.js";
import type { CheckoutOrchestratorDeps } from "./checkout-orchestrator.js";
import type { IPaymentCaptureGate, IPaymentEligibilityGate } from "./payment-eligibility.gate.js";
import type { PaymentRefundReconcileService } from "./payment-refund-reconcile.service.js";
import type { PaymentTierPolicy } from "./payment-tier.policy.js";
import type { CheckoutRailKind, ManualReviewReason } from "./payment-tier.policy.js";

export type CreatePendingPaymentResult = {
  paymentId: string;
  checkoutUrl: string | null;
  checkoutRail: CheckoutRailKind | null;
  manualReviewReason: ManualReviewReason | null;
};

/** Seller entity must not be in these states for refund. */
export const REFUND_BLOCKED_STATUSES = ["archived", "rejected"];

/** Resolved deps record built once in PaymentService constructor (post-default coalescing). */
export type PaymentServiceDeps = {
  lots: ILotRepository;
  payments: IPaymentWriteRepository;
  notificationDispatcher: NotificationDispatcher | null;
  notificationFactory: NotificationFactory;
  users: IUserRepository;
  accounting: IInvoiceAccountingProvider;
  paymentTierPolicy: PaymentTierPolicy;
  legalEntityRepository: ILegalEntityRepository | undefined;
  transactionRunner: import("@auction/persistence/interfaces").ITransactionRunner | undefined;
  domainEventSink: IDomainEventSink | undefined;
  stripePayments: IStripePaymentGateway | null;
  mediaUrlResolver: MediaUrlResolver | undefined;
  lotFulfilmentHooks: ILotFulfilmentPaymentHook | null;
  sales: ISaleRepository | null;
  /** Prices and stores each invoice with its lines and payment: the one way an invoice is raised. */
  invoiceRaiser: InvoiceRaiser;
  /** Moves an invoice's due date when a hold on it is released. */
  invoiceDueDates: InvoiceDueDateExtender | null;
  /** The stored invoice behind a payment: its lines and due date. */
  invoices: IBidInvoiceReader;
  /** The seller's terms for each new payment, stored with it, and the payment's legacy fee. */
  sellerTerms: ISellerTermsAtRaise;
  paymentCapture: IPaymentCaptureService | null;
  stripeCheckout: IStripeCheckoutService | null;
  payoutAdjustments: IPayoutAdjustmentService | null;
  paymentRefundReconcile: PaymentRefundReconcileService | null;
  /** The buyer-side refund record; a refund is not made without it. */
  paymentRefunds: IPaymentRefundLedger | null;
  /** Where a staff refund Stripe has not finished is kept until it is final. */
  refundWatch?: Pick<IStripeRefundWatchRepository, "watch"> | null;
  xeroPaymentRecorder: IXeroPaymentRecorder | null;
  addresses: IAddressRepository | null;
  settlementCompliance: ISettlementCompliancePolicy | null;
  xeroInvoiceBlocking: boolean;
  checkoutOrchestratorDeps: CheckoutOrchestratorDeps;
  /** Who may pay for a won lot. */
  buyerPaymentAuthority: IBuyerPaymentAuthority;
  /** Closed organisations and unverified personal buyers cannot pay (both ways of paying). */
  /** The one gate for who may pay and whose money may be captured (holds included). */
  paymentEligibility: IPaymentEligibilityGate & IPaymentCaptureGate;
  /** Closes a held invoice's open checkouts, so it cannot be paid while held. */
  heldCheckouts: Pick<IHeldInvoiceCheckouts, "close"> | null;
  /** Who is told an invoice is due: the winner and the account's payers. */
  invoiceRecipients: IInvoiceRecipients;
  /** The invoice Books issued for a buyer's payment rows; none wired means no invoice shown. */
  buyerInvoiceCopies?: IBuyerInvoiceCopies | null;
};
