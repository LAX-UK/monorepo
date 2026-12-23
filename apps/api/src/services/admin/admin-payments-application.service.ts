import type { ListPaymentsAdminTableFilter } from "@auction/persistence/interfaces";
import type { StaffRoles } from "@auction/types";
import type { Result } from "neverthrow";
import type { AuthzError, PaymentProviderError } from "../../lib/errors.js";
import type { IAdminPaymentsApplicationService } from "../interfaces/admin-routes.js";
import type { IPaymentAdminService } from "../interfaces/payment-service.js";
import type {
  IPaymentGroupDeliveryRefunds,
  RefundDeliveryInput,
  RefundDeliveryOutcome,
} from "../payment-group/payment-group-delivery-refund.service.js";
import type { IUnappliedMoneyHandling } from "../payment/unapplied-money-handling.service.js";
import type { AdminPaymentListQueryService } from "./admin-payment-list-query.service.js";

export class AdminPaymentsApplicationService implements IAdminPaymentsApplicationService {
  constructor(
    private readonly payments: IPaymentAdminService,
    private readonly paymentListQuery: AdminPaymentListQueryService,
    private readonly unappliedMoney: IUnappliedMoneyHandling,
    private readonly deliveryRefunds: IPaymentGroupDeliveryRefunds,
  ) {}

  refundGroupDelivery(
    input: RefundDeliveryInput,
  ): Promise<Result<RefundDeliveryOutcome, AuthzError | PaymentProviderError>> {
    return this.deliveryRefunds.refundDelivery(input);
  }

  markUnappliedMoneyHandled(
    adminUserId: string,
    userRole: string,
    dedupeKey: string,
    userStaffRoles: StaffRoles | undefined,
    reason: string,
  ): Promise<Result<void, AuthzError>> {
    return this.unappliedMoney.markHandled({
      actorUserId: adminUserId,
      role: userRole,
      staffRoles: userStaffRoles,
      dedupeKey,
      reason,
    });
  }

  releaseManualReviewForCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError>> {
    return this.payments.releaseManualReviewForCapture(
      adminUserId,
      userRole,
      paymentId,
      userStaffRoles,
    );
  }

  recordBankTransferReceived(
    ...args: Parameters<IPaymentAdminService["recordBankTransferReceived"]>
  ): ReturnType<IPaymentAdminService["recordBankTransferReceived"]> {
    return this.payments.recordBankTransferReceived(...args);
  }

  reinstateBlockedCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<void, AuthzError>> {
    return this.payments.reinstateBlockedCapture(adminUserId, userRole, paymentId, userStaffRoles);
  }

  refundBlockedCapture(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles: StaffRoles | undefined,
    reason?: string,
  ): Promise<Result<void, AuthzError>> {
    return this.payments.refundBlockedCapture(
      adminUserId,
      userRole,
      paymentId,
      userStaffRoles,
      reason,
    );
  }

  refundManualReviewPayment(
    adminUserId: string,
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
    reason?: string,
  ): Promise<Result<void, AuthzError>> {
    return this.payments.refundManualReviewPayment(
      adminUserId,
      userRole,
      paymentId,
      userStaffRoles,
      reason,
    );
  }

  syncPaymentFromXeroAsAdmin(
    userRole: string,
    paymentId: string,
    userStaffRoles?: StaffRoles | undefined,
  ): Promise<Result<{ ok: boolean; error?: string }, AuthzError>> {
    return this.payments.syncPaymentFromXeroAsAdmin(userRole, paymentId, userStaffRoles);
  }

  listPage(filter: ListPaymentsAdminTableFilter) {
    return this.paymentListQuery.getPage(filter);
  }
}
