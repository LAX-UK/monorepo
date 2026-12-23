import { CONDITION_REPORT_DECLINE_REASON } from "@/components/admin/staff/decision-reasons";
import type { StaffConfirmRequest } from "@/components/admin/staff/use-staff-confirm";
import { adminDeclineConditionReportResultAction } from "@/lib/actions/admin";

/**
 * The confirm for declining a condition report request, with the reason the buyer is told. The
 * condition reports list and the dashboard inbox share it; the inbox passes its own `run` so the
 * decision is also counted as dashboard work.
 */
export function declineConditionReportRequest(
  request: { id: string; lotTitle: string },
  options: { run?: StaffConfirmRequest["run"]; onSuccess?: () => void } = {},
): StaffConfirmRequest {
  return {
    title: `Decline the request for ${request.lotTitle}?`,
    description:
      "No condition report will be published for this lot, and the request closes. The buyer is told. This cannot be undone.",
    confirmLabel: "Decline request",
    cancelLabel: "Keep request",
    tone: "danger",
    reason: CONDITION_REPORT_DECLINE_REASON,
    run:
      options.run ?? (({ reason }) => adminDeclineConditionReportResultAction(request.id, reason)),
    success: "Request declined",
    ...(options.onSuccess ? { onSuccess: options.onSuccess } : {}),
  };
}
