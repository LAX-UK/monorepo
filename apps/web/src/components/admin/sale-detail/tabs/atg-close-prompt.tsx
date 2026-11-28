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
  /** The moment the advice is read at; tests pin it. */
  now?: Date;
};

const lotName = (lot: AtgOpenLotRef) => (lot.lotNumber != null ? String(lot.lotNumber) : lot.title);

/** "Lot 12", "Lots 12 and 14", "Lots 12, 14 and 15": the lots a sentence is about. */
function lotList(lots: readonly AtgOpenLotRef[]): string {
  const names = lots.map(lotName);
  if (names.length === 1) return `Lot ${names[0]}`;
  const last = names[names.length - 1];
  return `Lots ${names.slice(0, -1).join(", ")} and ${last}`;
}

/** What is wrong with the lots that are still open, when the prompt offers Close despite them. */
function stuckLines(advice: AtgCloseAdvice): string[] {
  const lines: string[] = [];
  if (advice.unknownStatusLots.length > 0) {
    const many = advice.unknownStatusLots.length > 1;
    lines.push(
      `${lotList(advice.unknownStatusLots)} ${many ? "show" : "shows"} a status LAX doesn't recognise.`,
    );
  }
  if (advice.overdueLots.length > 0) {
    const many = advice.overdueLots.length > 1;
    lines.push(
      `${lotList(advice.overdueLots)} ${many ? "are" : "is"} still open more than 30 minutes after the sale end.`,
    );
  }
  if (lines.length > 0) lines.push("Check in Toolbox that they have ended, then close.");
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
 * Shown once lots of a published auction have ended on ATG. While lots are open it only says how
 * many have ended. With nothing open, or only stuck lots open, it asks staff to close, with the
 * same Close action and confirm as the rest of the tab.
 */
export function AtgClosePrompt({ view, busy, onClose, now = new Date() }: Props) {
  const advice = atgCloseAdvice(view, now);
  if (!advice) return null;
  if (advice.kind === "progress") return <Progress advice={advice} />;
  const over = advice.sentCount === advice.endedCount;
  return (
    <Alert variant="warning">
      <AlertTitle>
        {over ? "Bidding has ended on ATG. Close the auction." : "Close the auction on ATG."}
      </AlertTitle>
      <AlertDescription className="space-y-3">
        <p>
          {over && advice.lastLotEndedAt
            ? `The last lot closed at ${formatDateTime(advice.lastLotEndedAt)}. `
            : null}
          {stuckLines(advice).join(" ")}
          {over
            ? " Until you close it, lax.bid says bidding has closed and results are to follow. "
            : " "}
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
