import { formatDateTime } from "@/lib/ui/format";
import {
  type AtgCloseAdvice,
  type AtgOpenLotRef,
  type AtgSaleSyncView,
  atgCloseAdvice,
} from "@auction/types";
import { Alert, AlertDescription, AlertTitle } from "@auction/ui/components/alert";
import { Button } from "@auction/ui/components/button";

type Props = {
  view: Pick<AtgSaleSyncView, "remoteStatus" | "lots" | "results" | "saleEndsAt">;
  busy: boolean;
  /** Left out for staff who cannot close the auction: they still see the prompt. */
  onClose?: (() => void) | undefined;
  /** The server's time: the check depends on it, and a browser clock can be wrong. */
  now: Date;
};

const MAX_NAMED_LOTS = 5;
const lotName = (lot: AtgOpenLotRef) => (lot.lotNumber != null ? String(lot.lotNumber) : lot.title);

/** "Lot 12", "Lots 12 and 14", "Lots 1, 2, 3, 4, 5 and 146 more": the lots a sentence is about. */
function lotList(lots: readonly AtgOpenLotRef[]): string {
  const names = lots.slice(0, MAX_NAMED_LOTS).map(lotName);
  const more = lots.length - names.length;
  if (more > 0) return `Lots ${names.join(", ")} and ${more} more`;
  if (names.length === 1) return `Lot ${names[0]}`;
  const last = names[names.length - 1];
  return `Lots ${names.slice(0, -1).join(", ")} and ${last}`;
}

/** What is wrong with the lots still open when the prompt asks staff to check them. */
function checkLines(advice: AtgCloseAdvice): string[] {
  const lines: string[] = [];
  if (advice.unknownStatusLots.length > 0) {
    const many = advice.unknownStatusLots.length > 1;
    lines.push(
      `${lotList(advice.unknownStatusLots)} ${many ? "show" : "shows"} a status LAX doesn't recognise.`,
    );
  }
  if (advice.stalledLots.length > 0) {
    const many = advice.stalledLots.length > 1;
    lines.push(
      `${lotList(advice.stalledLots)} ${many ? "are" : "is"} still open and no lot has ended in the last 30 minutes.`,
    );
  }
  lines.push("Check in Toolbox that they have ended, then close.");
  return lines;
}

function Progress({ advice }: { advice: AtgCloseAdvice }) {
  return (
    <Alert>
      <AlertTitle>
        Lots are closing on ATG: {advice.endedCount} of {advice.sentCount} ended
      </AlertTitle>
      <AlertDescription>
        Lots close one by one. The auction can be closed once every lot has ended.
      </AlertDescription>
    </Alert>
  );
}

/**
 * Shown once lots of a published auction have ended on ATG. While lots are closing it only says
 * how many have ended. Once nothing is open ("ready"), or the close has stalled ("check"), it asks
 * staff to close, with the same Close action and confirm as the rest of the tab.
 */
export function AtgClosePrompt({ view, busy, onClose, now }: Props) {
  const advice = atgCloseAdvice(view, now);
  if (!advice) return null;
  if (advice.kind === "progress") return <Progress advice={advice} />;
  const ready = advice.kind === "ready";
  return (
    <Alert variant="warning">
      <AlertTitle>
        {ready ? "Bidding has ended on ATG. Close the auction." : "Check the open lots on ATG."}
      </AlertTitle>
      <AlertDescription className="space-y-3">
        <p>
          {ready && advice.lastLotEndedAt
            ? `The last lot closed at ${formatDateTime(advice.lastLotEndedAt)}. `
            : null}
          {ready
            ? "Until you close it, lax.bid says bidding has closed and results are to follow. "
            : `${checkLines(advice).join(" ")} `}
          Closing shows the results on lax.bid and starts settlement. Closing can't be undone.
        </p>
        {onClose ? (
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Close on ATG
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
