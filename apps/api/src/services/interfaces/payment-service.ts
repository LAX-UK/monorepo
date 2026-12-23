import type { PaymentRecord } from "@auction/persistence/interfaces";
import type { StaffRoles } from "@auction/types";
import type { Result } from "neverthrow";
import type { AuthzError, LotError, PaymentProviderError } from "../../lib/errors.js";
import type { MyPaymentRowDTO } from "../payment-me-presenter.js";
import type { RecordBankTransferInput } from "../payment/payment-bank-transfer-ops.js";
import type { BuyerPaymentListOptions, EntityWonLotDTO } from "../payment/payment-buyer-ops.js";
import type { CreatePendingPaymentResult } from "../payment/payment-service-types.js";

export type { CreatePendingPaymentResult } from "../payment/payment-service-types.js";

export interface IPaymentBuyerService {
  createPendingForWinner(
    buyerId: string,
    lotId: string,
    addressId: string,
  ): Promise<Result<CreatePendingPaymentResult, AuthzError | LotError | PaymentProviderError>>;

  listForBuyer(buyerId: string): Promise<PaymentRecord[]>;

  listMyPaymentsForBuyerApi(
    userId: string,
    options: BuyerPaymentListOptions,
  ): Promise<{ data: MyPaymentRowDTO[] }>;

  listEntityPaymentsForBuyerApi(
    legalEntityId: string,
    options: BuyerPaymentListOptions,
  ): Promise<{ data: MyPaymentRowDTO[] }>;

  listEntityWonLots(
    legalEntityId: string,
    options: { limit: number; offset: number; includeHammerPrice: boolean },
  ): Promise<{ data: EntityWonLotDTO[] }>;

  getBuyerComplianceGateStatus(
    userId: string,
  ): Promise<{ status: "clear" | "aml_hold" | "source_of_funds_required" }>;

  cancelPendingAsBuyer(
    buyerId: string,
    paymentId: string,
  ): Promise<Result<void, AuthzError | LotError>>;
}

export interface IPaymentAdminService {
  listAllForAdmin(
    userRole: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<PaymentRecord[], AuthzError>>;

  markCapturedByAdmin(
    adminUserId: string | null | undefined,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;

  releaseManualReviewForCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError>>;

  refundPayment(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
    /** The staff member's written reason, kept on the audit event. */
    staffReason?: string,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;

  /** Marks a held invoice above the online limit paid, from the bank transfer finance saw arrive. */
  recordBankTransferReceived(
    actor: { userId: string; role: string; staffRoles?: StaffRoles | undefined },
    paymentId: string,
    input: RecordBankTransferInput,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;

  /** Puts a closed payment back to paid when Stripe took the money after it was closed. */
  reinstateBlockedCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;

  /** Returns money Stripe took after the payment was closed. */
  refundBlockedCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles: StaffRoles | undefined,
    reason?: string,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;

  refundManualReviewPayment(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
    reason?: string,
  ): Promise<Result<void, AuthzError | PaymentProviderError>>;

  syncPaymentFromXeroAsAdmin(
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<{ ok: boolean; error?: string }, AuthzError>>;
}

export interface IPaymentMaintenanceService {
  countPendingOlderThanHours(hours: number): Promise<number>;

  sumCapturedBetween(start: Date, end: Date): Promise<string>;

  backfillXeroInvoiceForPayment(paymentId: string): Promise<{ ok: boolean; error?: string }>;
}
