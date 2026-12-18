import {
  type IEmailSender,
  SNAPSHOT_DISCARDED_AFTER_SEND,
  type TemplateName,
  isPermanentSendError,
  suppressionBlocksTemplate,
} from "@auction/email";
import type pino from "pino";
import type {
  EmailOutboxRow,
  IEmailOutboxRepository,
} from "../interfaces/email-outbox.repository.js";

export type SendEmailJobData = {
  outboxId: string;
};

type SendEmailUseCaseDeps = {
  outboxRepo: IEmailOutboxRepository;
  sender: IEmailSender;
  log: pino.Logger;
};

export async function sendEmailUseCase(
  { outboxRepo, sender, log }: SendEmailUseCaseDeps,
  data: SendEmailJobData,
): Promise<void> {
  const claim = await outboxRepo.claimForSend(data.outboxId);

  if (!claim) {
    throw new Error(`email_outbox row not found: ${data.outboxId}`);
  }
  const { row, claimed } = claim;
  if (!claimed) {
    if (row.status === "sent" || row.status === "suppressed" || row.status === "failed") {
      log.info({ outboxId: data.outboxId, status: row.status }, "email job already terminal");
    } else {
      log.info(
        { outboxId: data.outboxId, status: row.status },
        "email send skipped: outbox row claimed by another worker",
      );
    }
    return;
  }
  if (row.status !== "sending") {
    throw new Error(`email_outbox row ${data.outboxId} is not sendable (status=${row.status})`);
  }

  const to = await resolveRecipient(outboxRepo, row);

  const suppressionReason = await outboxRepo.findSuppression(row.toEmailHash);
  // An unsubscribe only silences optional mail; bounces and complaints silence everything.
  const suppressed =
    suppressionReason !== null && suppressionBlocksTemplate(suppressionReason, row.template);
  if (suppressed && row.category !== "auth") {
    await outboxRepo.markSuppressed(row.id, "suppressed_after_enqueue");
    log.info({ outboxId: row.id }, "email send skipped: address suppressed after enqueue");
    return;
  }
  if (suppressed && row.category === "auth") {
    log.warn({ outboxId: row.id }, "email send: auth mail to suppressed address (flagged)");
  }

  let providerMessageId: string | undefined;
  try {
    const result = await sender.send({
      outboxId: row.id,
      template: row.template as TemplateName,
      to,
      vars: row.vars as never,
      stream: row.stream,
      flaggedAddress: row.flaggedAddress,
      userId: row.userId,
    });
    providerMessageId = result.messageId;
    try {
      await outboxRepo.markSent(
        row.id,
        result.messageId,
        ...(SNAPSHOT_DISCARDED_AFTER_SEND.has(row.template) ? [{ discardSnapshot: true }] : []),
      );
    } catch (markErr) {
      const message = redactedSendError(markErr);
      await outboxRepo.markSentPersistenceFailed(row.id, result.messageId, message);
      log.error(
        { outboxId: row.id, messageId: result.messageId, err: message },
        "email provider accepted send but markSent failed; row left for reconciliation",
      );
      throw markErr;
    }
  } catch (err) {
    if (providerMessageId) {
      throw err;
    }
    const message = redactedSendError(err);
    if (isInactivePostmarkRecipient(err)) {
      await outboxRepo.insertSuppression(row.toEmailHash, "hard_bounce");
      await outboxRepo.markFailedOrPending(row.id, message, true);
      log.warn(
        { outboxId: row.id, toEmailHash: row.toEmailHash },
        "email send: inactive recipient",
      );
      return;
    }
    // A send that can never succeed is failed now; the queue's retries then find it terminal.
    const terminal = row.attempts >= 5 || isPermanentSendError(err);
    await outboxRepo.markFailedOrPending(row.id, message, terminal);
    throw err;
  }
}

const ADDRESS_IN_TEXT = /[^\s@<>"',;:()[\]]+@[^\s@<>"',;:()[\]]*[^\s@<>"',;:()[\].]/g;
const MAX_STORED_ERROR_LENGTH = 300;

/**
 * What is kept of a failed send: the error's name or code and its text with any address replaced.
 * The provider's text can quote the recipient ("Found inactive addresses: ..."), and the row
 * outlives the person.
 */
export function redactedSendError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code = err instanceof Error ? (err as { code?: unknown }).code : undefined;
  const label =
    typeof code === "string" || typeof code === "number"
      ? String(code)
      : err instanceof Error
        ? err.name
        : "Error";
  return `${label}: ${raw.replace(ADDRESS_IN_TEXT, "[address]")}`.slice(0, MAX_STORED_ERROR_LENGTH);
}

function isInactivePostmarkRecipient(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "InactiveRecipientsError") return true;
  return /inactive recipients/i.test(err.message);
}

async function resolveRecipient(
  outboxRepo: IEmailOutboxRepository,
  row: EmailOutboxRow,
): Promise<string> {
  if (row.toSnapshot) return row.toSnapshot;
  if (!row.userId) {
    throw new Error(`email_outbox row ${row.id} has no recipient snapshot or user_id`);
  }
  const email = await outboxRepo.resolveUserEmail(row.userId);
  if (!email) {
    await outboxRepo.markSuppressed(row.id, "recipient user not found");
    await outboxRepo.insertSuppression(row.toEmailHash, "manual");
    throw new Error(`email_outbox row ${row.id} recipient user not found`);
  }
  return email;
}
