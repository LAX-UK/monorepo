"use client";

import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import { clerkClose } from "@/features/saleroom/lib/clerk-commands.client";
import type { AdminSaleroomLeftOpen } from "@/lib/data/http/admin-saleroom.types";
import { Notice, StaffButton, formatStaffDateTime } from "@auction/staff-ui";

type Props = {
  saleId: string;
  leftOpen: AdminSaleroomLeftOpen;
  /** Called after the session closed, for a page that must read the room again. */
  onClosed?: () => void;
};

/**
 * Shown on the clerk console and the sale page while the API reports the room session as left
 * open. Closing runs the console's own Close session command (same permission and sign-in checks
 * on the API); nothing here closes a session by itself.
 */
export function RoomSessionOpenBanner({ saleId, leftOpen, onClosed }: Props) {
  const confirm = useStaffConfirm();
  const hours = leftOpen.idleHours;
  return (
    <>
      <Notice
        tone="warning"
        title="This room session is still open"
        actions={
          <StaffButton
            size="sm"
            variant="secondary"
            onClick={() =>
              confirm.ask({
                title: "Close the saleroom session?",
                description:
                  "Bidders and staff stop receiving live updates until you go live again. Lots still open then close on their timer.",
                confirmLabel: "Close session",
                cancelLabel: "Keep session open",
                tone: "danger",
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
        }
      >
        Nothing has happened in the room for {hours} {hours === 1 ? "hour" : "hours"} and the sale
        was due to end at {formatStaffDateTime(leftOpen.saleEndTime)}. Lots still open will not
        close on their timer until the session is closed.
      </Notice>
      {confirm.dialog}
    </>
  );
}
