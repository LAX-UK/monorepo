import { HeldPaymentFacts } from "@/components/admin/payments/held-payment-facts";
import type { StaffConfirmRequest } from "@/components/admin/staff/use-staff-confirm";
import {
  heldPaymentView,
  workActionDone,
  workItemSubject,
} from "@/lib/admin/dashboard/work-inbox.vm";
import {
  MANUAL_REVIEW_REFUND,
  MANUAL_REVIEW_RELEASE,
} from "@/lib/admin/finance/manual-review-copy";
import type { HeldPaymentView } from "@/lib/admin/finance/payments-staff-list.vm";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import { KeyValueList } from "@auction/staff-ui";

type Handlers = Pick<StaffConfirmRequest, "run" | "onSuccess">;

function facts(item: AdminWorkItem, view: HeldPaymentView | null, withRefund = false) {
  if (view && item.heldPayment) {
    return (
      <HeldPaymentFacts
        row={{ ...view, lotTitle: item.heldPayment.lotTitle }}
        withRefund={withRefund}
      />
    );
  }
  return item.subtitle ? (
    <KeyValueList items={[{ label: "Payment", value: item.subtitle }]} />
  ) : undefined;
}

/** The release confirm: the payments page's title, words and facts. */
export function releaseHeldPaymentRequest(
  item: AdminWorkItem,
  handlers: Handlers,
): StaffConfirmRequest {
  const view = heldPaymentView(item);
  return {
    title: view
      ? MANUAL_REVIEW_RELEASE.title(view.amount)
      : `Release ${workItemSubject(item)} for checkout?`,
    description: MANUAL_REVIEW_RELEASE.description,
    body: facts(item, view),
    confirmLabel: MANUAL_REVIEW_RELEASE.confirmLabel,
    stepUpAction: "release the payment for checkout",
    success: view ? `Released ${view.amount} for checkout` : workActionDone(item, "capture"),
    ...handlers,
  };
}

/** The refund confirm: the payments page's title, words, facts and reason field. */
export function refundHeldPaymentRequest(
  item: AdminWorkItem,
  handlers: Handlers,
): StaffConfirmRequest {
  const view = heldPaymentView(item);
  return {
    title: view
      ? MANUAL_REVIEW_REFUND.title(view.refundAmount, view.winner)
      : `Refund the payment for ${workItemSubject(item)}?`,
    description: MANUAL_REVIEW_REFUND.description,
    body: facts(item, view, true),
    confirmLabel: view ? MANUAL_REVIEW_REFUND.confirmLabel(view.refundAmount) : "Refund payment",
    tone: "danger",
    reason: MANUAL_REVIEW_REFUND.reason,
    stepUpAction: "refund the payment",
    success: view
      ? `Refunded ${view.refundAmount} to ${view.winner}`
      : workActionDone(item, "refund"),
    ...handlers,
  };
}
