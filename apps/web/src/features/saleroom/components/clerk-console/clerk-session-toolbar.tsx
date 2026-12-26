"use client";

import { SaleroomPendingSubmit } from "@/components/admin/saleroom-pending-form";
import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import {
  clerkClose,
  clerkGoLive,
  clerkPause,
  clerkResume,
} from "@/features/saleroom/lib/clerk-commands.client";
import {
  type ClerkLivePhase,
  clerkPhaseHasLotsToOffer,
} from "@/features/saleroom/lib/clerk-live-phase";
import { useClerkOffline } from "@/features/saleroom/lib/clerk-offline";
import { resolveClerkSessionControls } from "@/features/saleroom/lib/clerk-session-controls";
import type { ActionResult } from "@/lib/forms/form-result";
import type { PublicSaleroomSessionStatus } from "@/lib/saleroom/public-session-status";
import { StaffButton, cn } from "@auction/staff-ui";
import { useCallback, useState } from "react";

type Props = {
  saleId: string;
  livePhase: ClerkLivePhase;
  sessionStatus: PublicSaleroomSessionStatus["status"];
  sticky?: boolean;
  /**
   * Re-reads the session from the server. Called after every control, whether the server took
   * it or refused it, so the buttons show the state the server confirmed.
   */
  confirmFromServer?: () => Promise<unknown>;
};

/** Said in place of Close session while the sale still has lots to offer. */
const END_EARLY_NOTE = "To end the sale early, use End sale in the sale's admin page.";
const CLOSE_NOT_OFFERED_NOTE = `Use Pause for a break. ${END_EARLY_NOTE}`;
const CLOSE_NOT_OFFERED_PAUSED_NOTE = `Resume when the room is ready. ${END_EARLY_NOTE}`;

/**
 * Takes the room live, pauses and resumes it, and closes it once every lot is done (until then
 * Pause is the tool for a break, and ending the sale in its admin page finishes it early). It is
 * empty once the sale has ended. Once the sale is running the bar stays under the top bar while
 * the page scrolls, so Pause is always in reach.
 */
export function ClerkSessionToolbar({
  saleId,
  livePhase,
  sessionStatus,
  sticky = false,
  confirmFromServer,
}: Props) {
  const confirm = useStaffConfirm();
  const offline = useClerkOffline();
  const [confirming, setConfirming] = useState(false);
  const { canGoLive, canPause, canResume, canClose } = resolveClerkSessionControls({
    status: sessionStatus,
    confirming,
  });

  // Holds every control until the server has been asked again what state the room is in: the
  // realtime event for this change can be missed (the socket joins after it was sent), and a
  // console left on the old state offers Pause on a room the server has already paused.
  const runControl = useCallback(
    async <T,>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
      setConfirming(true);
      try {
        return await action();
      } finally {
        try {
          await confirmFromServer?.();
        } finally {
          setConfirming(false);
        }
      }
    },
    [confirmFromServer],
  );
  const concluded = livePhase === "concluded";
  const lotsStillOpen = clerkPhaseHasLotsToOffer(livePhase);

  // The sale has ended and its room is closed: there is nothing left to control, and the alert
  // above says so. Offering Go live here would only be refused.
  if (livePhase === "ended") return null;

  return (
    <div
      className={cn(
        sticky &&
          "sticky top-13 z-20 -mx-4 border-b border-staff-line bg-staff-canvas px-4 py-3 md:-mx-8 md:px-8",
      )}
    >
      <section aria-label="Session controls" className="flex flex-wrap items-center gap-2">
        {livePhase === "setup" ? (
          <>
            <SaleroomPendingSubmit
              pendingLabel="Going live…"
              variant="primary"
              size="lg"
              disabled={!canGoLive}
              onRun={() => runControl(() => clerkGoLive({ saleId }))}
            >
              Go live
            </SaleroomPendingSubmit>
            {canResume ? (
              <SaleroomPendingSubmit
                pendingLabel="Resuming…"
                variant="secondary"
                size="lg"
                onRun={() => runControl(() => clerkResume({ saleId }))}
              >
                Resume
              </SaleroomPendingSubmit>
            ) : null}
          </>
        ) : null}
        {livePhase === "paused" ? (
          <SaleroomPendingSubmit
            pendingLabel="Resuming…"
            variant="primary"
            size="lg"
            disabled={!canResume}
            onRun={() => runControl(() => clerkResume({ saleId }))}
          >
            Resume
          </SaleroomPendingSubmit>
        ) : null}
        {livePhase === "betweenLots" || livePhase === "selling" ? (
          <SaleroomPendingSubmit
            pendingLabel="Pausing…"
            variant="secondary"
            size="lg"
            disabled={!canPause}
            onRun={() => runControl(() => clerkPause({ saleId }))}
          >
            Pause
          </SaleroomPendingSubmit>
        ) : null}
        {concluded ? (
          <StaffButton
            variant="primary"
            size="lg"
            disabled={!canClose || offline}
            onClick={() =>
              confirm.ask({
                title: "Close the saleroom session?",
                description: "All lots are done. Closing ends live updates for bidders and staff.",
                confirmLabel: "Close session",
                cancelLabel: "Keep session open",
                tone: "default",
                success: "Saleroom session closed",
                run: async () => {
                  const result = await runControl(() => clerkClose({ saleId }));
                  return result.ok ? { ok: true } : { ok: false, error: result.error };
                },
              })
            }
          >
            Close session
          </StaffButton>
        ) : null}
        {lotsStillOpen ? (
          <p className="text-staff-sm text-staff-muted">
            {livePhase === "paused" ? CLOSE_NOT_OFFERED_PAUSED_NOTE : CLOSE_NOT_OFFERED_NOTE}
          </p>
        ) : null}
      </section>
      {confirm.dialog}
    </div>
  );
}
