import { formatDateTime } from "@/lib/ui/format";
import { type AtgSaleSyncView, atgCloseAdvice } from "@auction/types";
import { Alert, AlertDescription, AlertTitle } from "@auction/ui/components/alert";
import { Button } from "@auction/ui/components/button";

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
    <Alert variant="warning">
      <AlertTitle>Bidding has ended on ATG. Close the auction.</AlertTitle>
      <AlertDescription className="space-y-3">
        <p>
          {advice.lastLotEndedAt
            ? `The last lot closed at ${formatDateTime(advice.lastLotEndedAt)}. `
            : null}
          Until you close it, lax.bid says bidding has closed and results are to follow. Closing
          shows the results there and starts settlement. Closing can't be undone.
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
