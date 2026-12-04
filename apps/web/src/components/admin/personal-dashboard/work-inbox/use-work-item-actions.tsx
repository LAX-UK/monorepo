"use client";

import { declineConditionReportRequest } from "@/components/admin/condition-reports/decline-condition-report-request";
import { rejectRegistrationRequest } from "@/components/admin/sale-detail/tabs/reject-registration-request";
import {
  type StaffConfirmRequest,
  useStaffConfirm,
} from "@/components/admin/staff/use-staff-confirm";
import { rejectSubmissionRequest } from "@/components/admin/submissions/reject-submission-request";
import { executeWorkItemActionAction } from "@/lib/actions/admin/admin-work-item-actions";
import {
  WORK_ACTION_LABELS,
  heldPaymentFacts,
  workActionConfirm,
  workActionDone,
  workActionIsDestructive,
  workItemEntityId,
  workItemSubject,
} from "@/lib/admin/dashboard/work-inbox.vm";
import { MANUAL_REVIEW_REFUND } from "@/lib/admin/finance/manual-review-copy";
import type { AdminWorkItem, AdminWorkItemAction } from "@/lib/data/http/admin-work-items.schema";
import { notify } from "@/lib/ui/notify";
import { KeyValueList, type OverflowAction } from "@auction/staff-ui";
import { ADMIN_REFUND_BUYER_REASON_MIN } from "@auction/validators";
import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";

/** Runs one work item action through the server, as the inbox and its panel both do. */
export function runWorkItemAction(
  item: AdminWorkItem,
  action: AdminWorkItemAction,
  notes?: string,
  idempotencyKey?: string,
) {
  return executeWorkItemActionAction({
    itemId: item.id,
    kind: item.kind,
    action,
    saleId: item.saleId ?? undefined,
    registrationId: item.kind === "sale_registration" ? workItemEntityId(item) : undefined,
    bookingId: item.kind === "telephone_booking" ? workItemEntityId(item) : undefined,
    ...(notes ? { notes } : {}),
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });
}

/**
 * What the inbox asks before a decision that tells a customer: the same confirm, reason field
 * and limits the full screens use, with the reason sent as the action's notes.
 */
function customerDecisionRequest(
  item: AdminWorkItem,
  action: AdminWorkItemAction,
): StaffConfirmRequest | null {
  const run: StaffConfirmRequest["run"] = ({ reason }) => runWorkItemAction(item, action, reason);
  const id = workItemEntityId(item);
  switch (action) {
    case "reject":
      return rejectSubmissionRequest({ id, title: item.title }, run);
    case "decline":
      return declineConditionReportRequest({ id, lotTitle: workItemSubject(item) }, { run });
    case "reject_registration":
      return rejectRegistrationRequest(
        { saleId: item.saleId ?? "", registrationId: id, bidder: item.subtitle ?? "this bidder" },
        run,
      );
    default:
      return null;
  }
}

/**
 * A work item's actions for its `…` menu and its panel. Actions that move money, tell a customer
 * or cannot be taken back ask first through the kit confirm; a refund also asks for a reason kept
 * in the audit log, and a fresh sign-in when the API wants one. Rejecting or declining asks for
 * the written reason the customer is told. Quick actions run at once.
 */
export function useWorkItemActions({ onDone }: { onDone?: () => void } = {}) {
  const router = useRouter();
  const confirm = useStaffConfirm();
  const [running, startTransition] = useTransition();

  const run = useCallback(
    (item: AdminWorkItem, action: AdminWorkItemAction) => {
      if (action === "refund") {
        const held = item.kind === "payment_manual_review";
        // One key per dialog: a second press repeats the request, a reopened dialog starts anew.
        const key = held ? crypto.randomUUID() : undefined;
        confirm.ask({
          title: `Refund the payment for ${held ? workItemSubject(item) : item.title}?`,
          description: held
            ? MANUAL_REVIEW_REFUND.description
            : "The buyer gets the full amount back on their original payment method. A refund cannot be undone.",
          ...(item.subtitle
            ? {
                body: (
                  <KeyValueList
                    items={
                      held
                        ? heldPaymentFacts(item.subtitle)
                        : [{ label: "Payment", value: item.subtitle }]
                    }
                  />
                ),
              }
            : {}),
          confirmLabel: "Refund payment",
          cancelLabel: "Keep payment",
          tone: "danger",
          reason: MANUAL_REVIEW_REFUND.reason,
          stepUpAction: "refund the payment",
          run: ({ reason }) => runWorkItemAction(item, action, reason, key),
          success: workActionDone(item, action),
          onSuccess: () => {
            onDone?.();
            router.refresh();
          },
        });
        return;
      }
      if (action === "mark_handled") {
        confirm.ask({
          title: "Mark this money handled?",
          description:
            "Use this when the money has been dealt with another way than a refund, for example applied to another invoice. Nothing is paid or refunded.",
          ...(item.subtitle
            ? {
                body: (
                  <KeyValueList
                    items={[
                      { label: "Money", value: item.subtitle },
                      ...(item.hint ? [{ label: "Possible payment", value: item.hint }] : []),
                    ]}
                  />
                ),
              }
            : {}),
          confirmLabel: "Mark handled",
          cancelLabel: "Keep open",
          tone: "default",
          reason: {
            label: "What was done with the money",
            description: "Kept on the record with your name.",
            minLength: ADMIN_REFUND_BUYER_REASON_MIN,
          },
          stepUpAction: "mark the money handled",
          run: ({ reason }) => runWorkItemAction(item, action, reason),
          success: workActionDone(item, action),
          onSuccess: () => {
            onDone?.();
            router.refresh();
          },
        });
        return;
      }
      const decision = customerDecisionRequest(item, action);
      if (decision) {
        confirm.ask({
          ...decision,
          onSuccess: () => {
            onDone?.();
            router.refresh();
          },
        });
        return;
      }
      const ask = workActionConfirm(item, action);
      const key = action === "capture" ? crypto.randomUUID() : undefined;
      if (ask) {
        confirm.ask({
          ...ask,
          ...(action === "reinstate_payment" ? { stepUpAction: "reinstate the payment" } : {}),
          ...(action === "capture"
            ? {
                stepUpAction: "release the payment for checkout",
                ...(item.subtitle
                  ? { body: <KeyValueList items={heldPaymentFacts(item.subtitle)} /> }
                  : {}),
              }
            : {}),
          tone: workActionIsDestructive(action) ? "danger" : "default",
          run: () => runWorkItemAction(item, action, undefined, key),
          success: workActionDone(item, action),
          onSuccess: () => {
            onDone?.();
            router.refresh();
          },
        });
        return;
      }
      startTransition(async () => {
        const result = await runWorkItemAction(item, action);
        if (result.ok) {
          notify.success(workActionDone(item, action));
          onDone?.();
          router.refresh();
        } else {
          notify.error(result.error);
        }
      });
    },
    [confirm, onDone, router],
  );

  /** Every action the item offers, destructive last, then a link to its record. */
  const actionsFor = useCallback(
    (item: AdminWorkItem): OverflowAction[] => [
      ...item.actions.map((action) => ({
        id: action,
        label: WORK_ACTION_LABELS[action],
        ...(workActionIsDestructive(action) ? { tone: "danger" as const } : {}),
        disabled: running || confirm.busy,
        onSelect: () => run(item, action),
      })),
      { id: "open-record", label: "Open record", icon: ExternalLink, href: item.href },
    ],
    [confirm.busy, run, running],
  );

  return { run, actionsFor, running: running || confirm.busy, dialog: confirm.dialog };
}
