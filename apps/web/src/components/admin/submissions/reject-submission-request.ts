import { SUBMISSION_REJECT_REASON } from "@/components/admin/staff/decision-reasons";
import type { StaffConfirmRequest } from "@/components/admin/staff/use-staff-confirm";
import { adminRejectSubmissionResultAction } from "@/lib/actions/admin-submissions";

/**
 * The confirm for rejecting a submission, with the reason the seller is emailed. The submissions
 * list, the review page and the dashboard inbox share it; the inbox passes its own `run` so the
 * decision is also counted as dashboard work.
 */
export function rejectSubmissionRequest(
  submission: { id: string; title: string },
  run?: StaffConfirmRequest["run"],
): StaffConfirmRequest {
  return {
    title: `Reject ${submission.title}?`,
    description: "The seller is emailed your reason. A rejected submission cannot be reopened.",
    confirmLabel: "Reject submission",
    tone: "danger",
    reason: SUBMISSION_REJECT_REASON,
    run:
      run ??
      (({ reason }) =>
        adminRejectSubmissionResultAction(submission.id, { rejectionReason: reason })),
    success: `${submission.title} rejected. The seller has been told.`,
  };
}
