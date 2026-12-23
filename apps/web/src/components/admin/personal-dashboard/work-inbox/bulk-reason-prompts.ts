import {
  CONDITION_REPORT_DECLINE_REASON,
  REGISTRATION_REJECT_REASON,
  SUBMISSION_REJECT_REASON,
} from "@/components/admin/staff/decision-reasons";
import type { BulkReasonPromptConfig } from "@/lib/admin/bulk-ops/types";
import type { AdminWorkItemAction } from "@/lib/data/http/admin-work-items.schema";
import type { ConfirmReason } from "@auction/staff-ui";

function bulkReasonPrompt(
  reason: ConfirmReason,
  copy: { title: string; description: string; placeholder: string; actionLabel: string },
): BulkReasonPromptConfig {
  return {
    ...copy,
    fieldLabel: reason.label,
    ...(typeof reason.description === "string" ? { fieldDescription: reason.description } : {}),
    ...(reason.minLength ? { minLength: reason.minLength } : {}),
    ...(reason.maxLength ? { maxLength: reason.maxLength } : {}),
  };
}

/**
 * The inbox decisions that tell a customer ask for one written reason before they run on a
 * selection, with the same limits as the single-item confirm. The reason goes to every item.
 */
export const BULK_REASON_PROMPTS: Partial<Record<AdminWorkItemAction, BulkReasonPromptConfig>> = {
  reject: bulkReasonPrompt(SUBMISSION_REJECT_REASON, {
    title: "Reject the selected submissions?",
    description: "Each seller is emailed your reason. Rejected submissions cannot be reopened.",
    placeholder: "Why these are not accepted",
    actionLabel: "Reject submissions",
  }),
  decline: bulkReasonPrompt(CONDITION_REPORT_DECLINE_REASON, {
    title: "Decline the selected requests?",
    description:
      "No condition reports will be published for these lots, and each buyer is told. This cannot be undone.",
    placeholder: "Why these cannot be fulfilled",
    actionLabel: "Decline requests",
  }),
  reject_registration: bulkReasonPrompt(REGISTRATION_REJECT_REASON, {
    title: "Reject the selected registrations?",
    description: "These bidders will not be able to bid in their sale unless they register again.",
    placeholder: "Why these are not accepted",
    actionLabel: "Reject registrations",
  }),
};
