import { Notice, StaffButton, StaffDate } from "@auction/staff-ui";
import { type AtgSaleSyncView, atgCloseAdvice } from "@auction/types";

type Props = {
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results">;
  busy: boolean;
  /** Left out for staff who cannot close the auction: they still see the prompt. */
  onClose?: (() => void) | undefined;
};

/**
 * Shown when ATG has ended every lot of a published auction and nobody has closed it yet; nothing
 * otherwise.
 */
export function AtgClosePrompt({ view, busy, onClose }: Props) {
  const advice = atgCloseAdvice(view);
  if (!advice) return null;
  return (
    <Notice
      tone="warning"
      title="Bidding has ended on ATG. Close the auction."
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
      {advice.lastLotEndedAt ? (
        <>
          The last lot closed at <StaffDate value={advice.lastLotEndedAt} withTime />.{" "}
        </>
      ) : null}
      Until you close it, lax.bid says bidding has closed and results are to follow. Closing shows
      the results there and starts settlement. Closing can't be undone.
    </Notice>
  );
}
