import { Notice, StaffButton, StaffDate } from "@auction/staff-ui";
import { type AtgCloseAdvice, type AtgSaleSyncView, atgCloseAdvice } from "@auction/types";

type Props = {
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results">;
  saleEndTime: Date;
  busy: boolean;
  /** Left out for staff who cannot close the auction: they still see the prompt. */
  onClose?: (() => void) | undefined;
  /** The moment the advice is read at; tests pin it. */
  now?: Date;
};

function lotsWord(count: number): string {
  return count === 1 ? "1 lot" : `${count} lots`;
}

function checkLine(advice: Extract<AtgCloseAdvice, { kind: "check" }>): string {
  if (advice.unrecognisedCount > 0) {
    const verb = advice.unrecognisedCount === 1 ? "shows" : "show";
    return `${lotsWord(advice.unrecognisedCount)} ${verb} a status LAX doesn't recognise. Check in Toolbox that they have ended, then close.`;
  }
  const verb = advice.openLotCount === 1 ? "is" : "are";
  return `${lotsWord(advice.openLotCount)} ${verb} still open more than 30 minutes after the sale ended. Check in Toolbox that they have ended, then close.`;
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
export function AtgClosePrompt({ view, saleEndTime, busy, onClose, now = new Date() }: Props) {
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
