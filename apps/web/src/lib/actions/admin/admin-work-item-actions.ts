"use server";

import {
  adminAssignSubmissionResultAction,
  adminRejectSubmissionResultAction,
  adminStartSubmissionReviewResultAction,
} from "@/lib/actions/admin-submissions";
import {
  markUnappliedMoneyHandledResultAction,
  refundBlockedCaptureResultAction,
  reinstateBlockedCaptureResultAction,
} from "@/lib/actions/admin/admin-blocked-capture";
import {
  refundManualReviewPaymentResultAction,
  releaseManualReviewPaymentResultAction,
} from "@/lib/actions/admin/admin-manual-review";
import { recordDashboardTelemetry } from "@/lib/admin/dashboard/dashboard-telemetry";
import { denyUnlessAdminCapability } from "@/lib/auth/assert-admin-action-capability";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import type { AdminWorkItemAction } from "@/lib/data/http/admin-work-items.schema";
import { getWriteContainer } from "@/lib/data/write-container.server";
import { type ActionResult, actionFailure, actionSuccess } from "@/lib/forms/form-result";
import {
  CONDITION_REPORTS_ACCESS,
  LOT_FULFILMENT_ACCESS,
  PAYMENT_WRITE_ACCESS,
  SALES_ACCESS,
  SUBMISSIONS_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { SUBMISSION_REJECTION_REASON_MIN } from "@auction/validators";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const workItemActionInput = z.object({
  itemId: z.string().trim().min(1),
  kind: z.string().trim().min(1),
  action: z.string().trim().min(1),
  saleId: z.string().trim().optional(),
  registrationId: z.string().trim().optional(),
  bookingId: z.string().trim().optional(),
  notes: z.string().trim().max(2000).optional(),
  /** One per dialog, so a repeated press repeats one request. */
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

/** The record an item is about: everything after "kind:" (a source id may itself hold colons). */
function entityId(itemId: string): string {
  const at = itemId.indexOf(":");
  return at >= 0 ? itemId.slice(at + 1) : itemId;
}

/** A failure when a decision that tells a customer has no written reason; null when it has one. */
function missingReason(
  notes: string | undefined,
  message: string,
  minLength = 1,
): ActionResult<void> | null {
  return (notes?.trim().length ?? 0) >= minLength
    ? null
    : actionFailure(message, { reason: [message] }, 400);
}

function keyOption(idempotencyKey: string | undefined): { idempotencyKey?: string } {
  return idempotencyKey ? { idempotencyKey } : {};
}

function unsupported(kind: string, action: string): ActionResult<void> {
  return actionFailure(`Unsupported action ${action} for kind ${kind}`);
}

async function runWithTelemetry(
  kind: string,
  action: string,
  fn: () => Promise<ActionResult<void>>,
): Promise<ActionResult<void>> {
  const result = await fn();
  if (result.ok) {
    recordDashboardTelemetry({
      kind: "work_item_action",
      itemKind: kind,
      action,
    });
  }
  return result;
}

export async function executeWorkItemActionAction(input: unknown): Promise<ActionResult<void>> {
  return instrumentServerAction("executeWorkItemActionAction", async () => {
    const parsed = workItemActionInput.safeParse(input);
    if (!parsed.success) return actionFailure("Invalid work item action");
    const { itemId, kind, action, saleId, registrationId, bookingId, notes, idempotencyKey } =
      parsed.data;
    const id = entityId(itemId);

    switch (action as AdminWorkItemAction) {
      case "start_review": {
        const denied = await denyUnlessAdminCapability(SUBMISSIONS_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, () => adminStartSubmissionReviewResultAction(id));
      }
      case "reject": {
        const denied = await denyUnlessAdminCapability(SUBMISSIONS_ACCESS);
        if (denied) return denied;
        // The seller is emailed this text, so a missing reason is refused, never replaced.
        const missing = missingReason(
          notes,
          `Enter a reason of at least ${SUBMISSION_REJECTION_REASON_MIN} characters.`,
          SUBMISSION_REJECTION_REASON_MIN,
        );
        if (missing) return missing;
        return runWithTelemetry(kind, action, () =>
          adminRejectSubmissionResultAction(id, { rejectionReason: notes?.trim() ?? "" }),
        );
      }
      case "assign_to_me": {
        const denied = await denyUnlessAdminCapability(SUBMISSIONS_ACCESS);
        if (denied) return denied;
        const user = await requireAuthenticatedUser({
          shell: "staff",
          loginNext: "/admin",
        });
        return runWithTelemetry(kind, action, () => adminAssignSubmissionResultAction(id, user.id));
      }
      case "capture": {
        // A held payment is released through the payment page's own action, which checks the
        // permission itself, so the same checks, fresh sign-in and audit event apply.
        if (kind !== "payment_manual_review") return unsupported(kind, action);
        return runWithTelemetry(kind, action, () =>
          releaseManualReviewPaymentResultAction(id, keyOption(idempotencyKey)),
        );
      }
      case "mark_handled": {
        const denied = await denyUnlessAdminCapability(PAYMENT_WRITE_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, () =>
          markUnappliedMoneyHandledResultAction(id, { reason: notes ?? "" }),
        );
      }
      case "reinstate_payment": {
        const denied = await denyUnlessAdminCapability(PAYMENT_WRITE_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, () =>
          reinstateBlockedCaptureResultAction(id, keyOption(idempotencyKey)),
        );
      }
      case "refund": {
        // Each kind's own action checks the permission, as its page does.
        if (kind === "payment_capture_blocked") {
          return runWithTelemetry(kind, action, () =>
            refundBlockedCaptureResultAction(id, {
              reason: notes ?? "",
              ...keyOption(idempotencyKey),
            }),
          );
        }
        if (kind === "payment_manual_review") {
          return runWithTelemetry(kind, action, () =>
            refundManualReviewPaymentResultAction(id, {
              reason: notes ?? "",
              ...keyOption(idempotencyKey),
            }),
          );
        }
        return unsupported(kind, action);
      }
      case "mark_in_progress": {
        const denied = await denyUnlessAdminCapability(CONDITION_REPORTS_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminConditionReports.markInProgress(id);
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "decline": {
        const denied = await denyUnlessAdminCapability(CONDITION_REPORTS_ACCESS);
        if (denied) return denied;
        // The buyer is told the reason, so a decline without one is refused.
        const missing = missingReason(notes, "Enter a reason for declining.");
        if (missing) return missing;
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminConditionReports.decline(id, notes?.trim());
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "approve_registration": {
        const denied = await denyUnlessAdminCapability(SALES_ACCESS);
        if (denied) return denied;
        if (!saleId || !registrationId) return actionFailure("Missing registration context");
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminSaleRegistrations.approve(
            saleId,
            registrationId,
          );
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "reject_registration": {
        const denied = await denyUnlessAdminCapability(SALES_ACCESS);
        if (denied) return denied;
        if (!saleId || !registrationId) return actionFailure("Missing registration context");
        const missing = missingReason(notes, "Enter a reason for rejecting this registration.");
        if (missing) return missing;
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminSaleRegistrations.reject(
            saleId,
            registrationId,
            notes?.trim(),
          );
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "confirm_telephone": {
        const denied = await denyUnlessAdminCapability(SALES_ACCESS);
        if (denied) return denied;
        if (!saleId || !bookingId) return actionFailure("Missing telephone booking context");
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminTelephone.bookingAction(
            saleId,
            bookingId,
            "confirm",
          );
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "assign_clerk": {
        const denied = await denyUnlessAdminCapability(SALES_ACCESS);
        if (denied) return denied;
        if (!saleId || !bookingId) return actionFailure("Missing telephone booking context");
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminTelephone.bookingAction(
            saleId,
            bookingId,
            "assign-clerk",
          );
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "release_fulfilment": {
        const denied = await denyUnlessAdminCapability(LOT_FULFILMENT_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminLotFulfilment.release(id, {});
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "ready_for_collection": {
        const denied = await denyUnlessAdminCapability(LOT_FULFILMENT_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminLotFulfilment.readyForCollection(id);
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      case "delivered": {
        const denied = await denyUnlessAdminCapability(LOT_FULFILMENT_ACCESS);
        if (denied) return denied;
        return runWithTelemetry(kind, action, async () => {
          const res = await getWriteContainer().adminLotFulfilment.delivered(id);
          if (!res.ok) return actionFailure(res.message, undefined, res.status);
          revalidatePath("/admin");
          revalidatePath("/admin/works");
          return actionSuccess();
        });
      }
      default:
        return unsupported(kind, action);
    }
  });
}
