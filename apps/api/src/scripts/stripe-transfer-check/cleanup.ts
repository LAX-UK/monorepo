import type { TransferCheckPort } from "./port.js";
import { type CleanupOutcome, shapeError } from "./summary.js";

async function attempt(action: string, call: () => Promise<void>): Promise<CleanupOutcome> {
  try {
    await call();
    return { action, ok: true };
  } catch (error) {
    return { action, ok: false, error: shapeError(error) };
  }
}

/**
 * Best effort: takes back what is still on each transfer so the connected account holds nothing,
 * then deletes the account. Charges and refunds stay in the test account; Stripe cannot remove
 * them.
 */
export async function cleanUp(
  port: TransferCheckPort,
  runId: string,
  accountId: string,
  transferIds: readonly string[],
): Promise<CleanupOutcome[]> {
  const outcomes: CleanupOutcome[] = [];
  for (const transferId of transferIds) {
    outcomes.push(
      await attempt(`reverse what is left of ${transferId}`, async () => {
        const transfer = await port.getTransfer(transferId);
        const left = transfer.amount - transfer.amountReversed;
        if (left > 0)
          await port.reverseTransfer(transferId, left, `${runId}:cleanup:${transferId}`);
      }),
    );
  }
  outcomes.push(
    await attempt(`delete connected account ${accountId}`, () =>
      port.deleteConnectedAccount(accountId),
    ),
  );
  return outcomes;
}
