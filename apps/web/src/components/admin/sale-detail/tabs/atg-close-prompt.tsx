import { formatDateTime } from "@/lib/ui/format";
import { type AtgCloseAdvice, type AtgSaleSyncView, atgCloseAdvice } from "@auction/types";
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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What is wrong with the lots that are still open, when the prompt offers Close despite them. */
function stuckLines(advice: AtgCloseAdvice): string[] {
  const open = advice.sentCount - advice.endedCount;
  if (open === 0) return [];
  const lines: string[] = [];
  if (advice.unknownStatusCount > 0) {
    lines.push(
      `${plural(advice.unknownStatusCount, "lot shows", "lots show")} a status LAX doesn't recognise.`,
    );
  }
  const overdueOnly =
    advice.overdueCount - Math.min(advice.overdueCount, advice.unknownStatusCount);
  if (overdueOnly > 0) {
    lines.push(
      `${plural(overdueOnly, "lot is", "lots are")} still open more than 30 minutes after the sale end.`,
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
