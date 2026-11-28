import { Notice, StaffButton, StaffDate } from "@auction/staff-ui";
import { type AtgCloseAdvice, type AtgSaleSyncView, atgCloseAdvice } from "@auction/types";

type Props = {
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results">;
  saleEndTime: Date;
  busy: boolean;
  /** Left out for staff who cannot close the auction: they still see the prompt. */
  onClose?: (() => void) | undefined;
  /** The server's moment the advice is read at: the browser clock is never used. */
  now: Date;
};

/** "Lot 12", "Lot 12 and Lot 14", "Lot 12, Lot 14 and 2 more": the lots the sentence is about. */
function lotNames(names: readonly string[]): string {
  const shown = names.slice(0, 3);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  if (shown.length <= 2) return shown.join(" and ");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

function checkLine(advice: Extract<AtgCloseAdvice, { kind: "check" }>): string {
  const { unrecognisedLots: unknown, overdueLots: overdue } = advice;
  const parts: string[] = [];
  if (unknown.length > 0) {
    parts.push(
      `${lotNames(unknown)} ${unknown.length === 1 ? "shows" : "show"} a status LAX doesn't recognise.`,
    );
  }
  if (overdue.length > 0) {
    parts.push(
      `${lotNames(overdue)} ${overdue.length === 1 ? "is" : "are"} still open, and no lot has ended for 30 minutes.`,
    );
  }
  return `${parts.join(" ")} Check in Toolbox that they have ended, then close.`;
}

function CloseAction({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  // The same look as the destructive Close on ATG button in the actions below: one style only.
  return (
    <StaffButton size="sm" variant="danger-secondary" loading={busy} onClick={onClose}>
      Close on ATG
    </StaffButton>
  );
}

/**
 * What staff should know about closing, once lots have ended on ATG. While lots are still ending
 * on their own it is information only. It asks staff to close when every lot has ended, or when
 * the only lots left open are overdue or have a status LAX does not know (named, to check first).
 */
export function AtgClosePrompt({ view, saleEndTime, busy, onClose, now }: Props) {
  const advice = atgCloseAdvice(view, { endTime: saleEndTime, now });
  if (!advice) return null;
  if (advice.kind === "closing") {
    return (
      <Notice
        tone="info"
        title={`Lots are closing on ATG: ${advice.endedCount} of ${advice.totalCount} ended`}
      >
        Nothing to do yet. This page updates as ATG reports each lot.
      </Notice>
    );
  }
  const ready = advice.kind === "ready";
  return (
    <Notice
      tone="warning"
      title={
        ready ? "Bidding has ended on ATG. Close the auction." : "Check the lots still open on ATG"
      }
      {...(onClose ? { actions: <CloseAction busy={busy} onClose={onClose} /> } : {})}
    >
      {advice.lastLotEndedAt ? (
        <>
          The latest lot closed at <StaffDate value={advice.lastLotEndedAt} withTime />.{" "}
        </>
      ) : null}
      {ready
        ? "Until you close it, lax.bid says bidding has closed and results are to follow. "
        : `${checkLine(advice)} `}
      Closing shows the results on lax.bid and starts settlement. Closing can't be undone.
    </Notice>
  );
}
