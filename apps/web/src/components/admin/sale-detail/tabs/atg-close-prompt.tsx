import { Notice, StaffButton, StaffDate } from "@auction/staff-ui";
import { type AtgSaleSyncView, atgCloseAdvice } from "@auction/types";

type Props = {
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results">;
  busy: boolean;
  /** Left out for staff who cannot close the auction: they still see the prompt. */
  onClose?: (() => void) | undefined;
};

function openLotsLine(count: number): string {
  return count === 1 ? "1 lot is still open on ATG." : `${count} lots are still open on ATG.`;
}

/**
 * Shown once lots of a published auction have ended on ATG. With none open it asks staff to close;
 * with some open it says how many, and staff can still close with the same confirm. Nothing
 * otherwise.
 */
export function AtgClosePrompt({ view, busy, onClose }: Props) {
  const advice = atgCloseAdvice(view);
  if (!advice) return null;
  const over = advice.openLotCount === 0;
  return (
    <Notice
      tone="warning"
      title={over ? "Bidding has ended on ATG. Close the auction." : "Lots are closing on ATG."}
      {...(onClose
        ? {
            actions: (
              <StaffButton size="sm" variant="secondary" loading={busy} onClick={onClose}>
                Close on ATG
              </StaffButton>
            ),
          }
        : {})}
    >
      {over ? null : <>{openLotsLine(advice.openLotCount)} </>}
      {advice.lastLotEndedAt ? (
        <>
          {over ? "The last lot closed at " : "The latest lot closed at "}
          <StaffDate value={advice.lastLotEndedAt} withTime />.{" "}
        </>
      ) : null}
      {over
        ? "Until you close it, lax.bid says bidding has closed and results are to follow. "
        : "Check them in Toolbox before closing. "}
      Closing shows the results on lax.bid and starts settlement. Closing can't be undone.
    </Notice>
  );
}
