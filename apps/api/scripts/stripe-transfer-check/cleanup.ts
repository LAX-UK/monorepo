import type { TransferCheckPort } from "./port.js";
import { type CleanupOutcome, type Redactor, redactKeys, shapeError } from "./summary.js";

async function attempt(
  action: string,
  call: () => Promise<void>,
  redact: Redactor,
): Promise<CleanupOutcome> {
  try {
    await call();
    return { action, ok: true };
  } catch (error) {
    return { action, ok: false, error: shapeError(error, redact) };
  }
}

/** Every transfer sent to the account, as Stripe holds them; the run's own list if that fails. */
async function transfersToUndo(
  port: TransferCheckPort,
  accountId: string,
  known: readonly string[],
  outcomes: CleanupOutcome[],
  redact: Redactor,
): Promise<string[]> {
  const ids = new Set(known);
  outcomes.push(
    await attempt(
      `list transfers sent to ${accountId}`,
      async () => {
        for (const transfer of await port.listTransfers(accountId)) ids.add(transfer.id);
      },
      redact,
    ),
  );
  return [...ids];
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
  knownTransferIds: readonly string[],
  redact: Redactor = redactKeys,
): Promise<CleanupOutcome[]> {
  const outcomes: CleanupOutcome[] = [];
  const transferIds = await transfersToUndo(port, accountId, knownTransferIds, outcomes, redact);
  for (const transferId of transferIds) {
    outcomes.push(
      await attempt(
        `reverse what is left of ${transferId}`,
        async () => {
          const transfer = await port.getTransfer(transferId);
          const left = transfer.amount - transfer.amountReversed;
          if (left > 0)
            await port.reverseTransfer(transferId, left, `${runId}:cleanup:${transferId}`);
        },
        redact,
      ),
    );
  }
  outcomes.push(
    await attempt(
      `delete connected account ${accountId}`,
      () => port.deleteConnectedAccount(accountId),
      redact,
    ),
  );
  return outcomes;
}
