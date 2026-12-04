import { REGISTRATION_REJECT_REASON } from "@/components/admin/staff/decision-reasons";
import type { StaffConfirmRequest } from "@/components/admin/staff/use-staff-confirm";
import { adminDecideSaleRegistrationResultAction } from "@/lib/actions/admin";

/**
 * The confirm for rejecting a sale registration, with the reason kept on it. The sale's
 * Registrations tab and the dashboard inbox share it; the inbox passes its own `run` so the
 * decision is also counted as dashboard work.
 */
export function rejectRegistrationRequest(
  registration: { saleId: string; registrationId: string; bidder: string },
  run?: StaffConfirmRequest["run"],
): StaffConfirmRequest {
  return {
    title: `Reject ${registration.bidder}'s registration?`,
    description:
      "They will not be able to bid in this sale unless they register again. The reason is kept with the registration.",
    confirmLabel: "Reject registration",
    tone: "danger",
    reason: REGISTRATION_REJECT_REASON,
    run:
      run ??
      (({ reason }) =>
        adminDecideSaleRegistrationResultAction({
          saleId: registration.saleId,
          registrationId: registration.registrationId,
          decision: "reject",
          reason,
        })),
    success: `${registration.bidder}'s registration rejected`,
  };
}
