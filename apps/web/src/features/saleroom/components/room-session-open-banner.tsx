"use client";

import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import { clerkClose } from "@/features/saleroom/lib/clerk-commands.client";
import type { AdminSaleroomLeftOpen } from "@/lib/data/http/admin-saleroom.types";
import { Notice, StaffButton, formatStaffDateTime } from "@auction/staff-ui";

type Props = {
  saleId: string;
  leftOpen: AdminSaleroomLeftOpen;
  /**
   * The sale still has lots to offer. The room cannot be closed then: the banner says so and points
   * to End sale instead of offering Close session.
   */
  lotsStillOpen: boolean;
  /** Where the banner is shown: End sale is a button on the sale page, a page away from the console. */
  surface: "console" | "sale";
  /** Called after the session closed, for a page that must read the room again. */
  onClosed?: () => void;
};

const END_SALE_GUIDANCE: Record<Props["surface"], string> = {
  console: "To end the sale early, use End sale in the sale's admin page.",
  sale: "To end the sale early, use End sale on this page.",
};

/**
 * Shown on the clerk console and the sale page while the API reports the room session as left
 * open. While lots are still open it only says what to do; once every lot is done, or the sale has
 * ended, it offers the console's own Close session command (same permission and sign-in checks on
 * the API). Nothing here closes a session by itself.
 */
export function RoomSessionOpenBanner({
  saleId,
  leftOpen,
  lotsStillOpen,
  surface,
  onClosed,
}: Props) {
  const confirm = useStaffConfirm();
  const hours = leftOpen.idleHours;
  return (
    <>
      <Notice
        tone="warning"
        title="This room session is still open"
        actions={
          lotsStillOpen ? undefined : (
            <StaffButton
              size="sm"
              variant="secondary"
              onClick={() =>
                confirm.ask({
                  title: "Close the saleroom session?",
                  description:
                    "All lots are done. Closing ends live updates for bidders and staff.",
                  confirmLabel: "Close session",
                  cancelLabel: "Keep session open",
                  tone: "default",
                  success: "Saleroom session closed",
                  run: async () => {
                    const result = await clerkClose({ saleId });
                    if (result.ok) onClosed?.();
                    return result.ok ? { ok: true } : { ok: false, error: result.error };
                  },
                })
              }
            >
              Close session
            </StaffButton>
          )
        }
      >
        Nothing has happened in the room for {hours} {hours === 1 ? "hour" : "hours"} and the sale
        was due to end at {formatStaffDateTime(leftOpen.saleEndTime)}.{" "}
        {lotsStillOpen
          ? `Some lots are still open. ${END_SALE_GUIDANCE[surface]}`
          : "Every lot is done; close the session to end live updates."}
      </Notice>
      {confirm.dialog}
    </>
  );
}
