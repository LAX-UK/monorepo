import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import type { IEmailService } from "@auction/email";
import { FINANCE_ACCESS, adminRoutes } from "@auction/types";
import type { INotificationFanoutReader } from "../../interfaces/notification-fanout.reader.js";
import type { IStaffOpsRecipientReader } from "../../interfaces/staff-ops-recipient.reader.js";
import {
  type DisputeNeedsAllocationPayload,
  type SellerMoneyPayload,
  centsToAmount,
} from "./notification-fanout-helpers.js";

export async function fanoutDisputeOpened(options: {
  notificationFanoutReader: INotificationFanoutReader;
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  emailService: IEmailService;
  supportContactEmail: string;
  adminEmailAddress?: string | undefined;
  eventId: number;
  payload: SellerMoneyPayload;
}) {
  const sellerId = options.payload.sellerLegalEntityId;
  if (!sellerId) return;
  const name = await options.notificationFanoutReader.getEntityDisplayName(sellerId);
  const amount = centsToAmount(options.payload.amountCents);
  const recipients = await options.notificationFanoutReader.listEntityRecipients(sellerId);
  for (const recipient of recipients) {
    await options.emailService.enqueue({
      template: "dispute-opened-notice",
      to: recipient.email,
      userId: recipient.userId,
      vars: {
        recipientFirstName: recipient.firstName,
        entityName: name,
        amount,
        currency: options.payload.currency,
        reason: options.payload.reason ?? null,
        supportContactEmail: options.supportContactEmail,
      },
      category: "transactional",
      idempotencyKey: `dispute-opened-notice:${options.eventId}:${recipient.userId}`,
    });
  }
  const staffOps = await options.staffOpsRecipientReader.listRecipients();
  if (staffOps.length > 0) {
    for (const s of staffOps) {
      await options.emailService.enqueue({
        template: "dispute-opened-notice",
        to: s.email,
        userId: s.id,
        vars: {
          recipientFirstName: s.firstName ?? "Team",
          entityName: name,
          amount,
          currency: options.payload.currency,
          reason: options.payload.reason ?? null,
          supportContactEmail: options.supportContactEmail,
        },
        category: "transactional",
        idempotencyKey: `dispute-opened-notice:${options.eventId}:ops:${s.id}`,
      });
    }
  } else if (options.adminEmailAddress) {
    await options.emailService.enqueue({
      template: "dispute-opened-notice",
      to: options.adminEmailAddress,
      recipientResolution: "snapshot",
      vars: {
        recipientFirstName: "Ops Team",
        entityName: name,
        amount,
        currency: options.payload.currency,
        reason: options.payload.reason ?? null,
        supportContactEmail: options.supportContactEmail,
      },
      category: "transactional",
      idempotencyKey: `dispute-opened-notice:${options.eventId}:admin`,
    });
  }
}

export async function fanoutDisputeClosed(options: {
  notificationFanoutReader: INotificationFanoutReader;
  emailService: IEmailService;
  supportContactEmail: string;
  eventId: number;
  payload: SellerMoneyPayload;
}) {
  const sellerId = options.payload.sellerLegalEntityId;
  if (!sellerId) return;
  const name = await options.notificationFanoutReader.getEntityDisplayName(sellerId);
  const recipients = await options.notificationFanoutReader.listEntityRecipients(sellerId);
  for (const recipient of recipients) {
    await options.emailService.enqueue({
      template: "dispute-closed-notice",
      to: recipient.email,
      userId: recipient.userId,
      vars: {
        recipientFirstName: recipient.firstName,
        entityName: name,
        amount: centsToAmount(options.payload.amountCents),
        currency: options.payload.currency,
        outcome: options.payload.outcome ?? "closed",
        supportContactEmail: options.supportContactEmail,
      },
      category: "transactional",
      idempotencyKey: `dispute-closed-notice:${options.eventId}:${recipient.userId}`,
    });
  }
}

/** The respond-by deadline in the shared date style, e.g. "Wed 30 Dec, 23:59 GMT". */
function formatDueBy(dueBy: string | null | undefined): string | null {
  if (!dueBy) return null;
  const date = new Date(dueBy);
  if (Number.isNaN(date.getTime())) return null;
  return formatWhen(date, LONDON_TIME_ZONE, new Date());
}

/**
 * A dispute no single invoice carries yet (a combined charge, or one that matches nothing) has
 * no seller to tell, but the card network's respond-by clock is already running, so finance is
 * alerted at once with the due date and time and a link, and the ops inbox is always copied. It goes through the same email as an allocated
 * dispute and is sent once per recipient for the event; the event is published only when the
 * case is first recorded, never on later updates.
 */
export async function fanoutDisputeNeedsAllocation(options: {
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  emailService: IEmailService;
  supportContactEmail: string;
  adminEmailAddress?: string | undefined;
  webOrigin?: string | undefined;
  eventId: number;
  disputeCaseId: string;
  payload: DisputeNeedsAllocationPayload;
}) {
  const base = options.webOrigin?.replace(/\/$/, "") ?? "";
  const vars = {
    entityName:
      (options.payload.candidateCount ?? 0) > 0
        ? "a combined payment"
        : "a payment that matches no single invoice",
    amount: centsToAmount(options.payload.amountCents),
    currency: options.payload.currency,
    reason: options.payload.reason ?? null,
    supportContactEmail: options.supportContactEmail,
    needsAllocation: true,
    dueBy: formatDueBy(options.payload.dueBy),
    reviewUrl: `${base}${adminRoutes.disputes.case(options.disputeCaseId)}`,
  };
  const staffOps = await options.staffOpsRecipientReader.listRecipients(FINANCE_ACCESS);
  for (const s of staffOps) {
    await options.emailService.enqueue({
      template: "dispute-opened-notice",
      to: s.email,
      userId: s.id,
      vars: { ...vars, recipientFirstName: s.firstName ?? "Team" },
      category: "transactional",
      idempotencyKey: `dispute-opened-notice:${options.eventId}:ops:${s.id}`,
    });
  }
  // The ops inbox is always told, once: skipped only when a finance recipient already has it.
  const opsInbox = options.adminEmailAddress;
  if (opsInbox && !staffOps.some((s) => sameEmail(s.email, opsInbox))) {
    await options.emailService.enqueue({
      template: "dispute-opened-notice",
      to: opsInbox,
      recipientResolution: "snapshot",
      vars: { ...vars, recipientFirstName: "Ops Team" },
      category: "transactional",
      idempotencyKey: `dispute-opened-notice:${options.eventId}:admin`,
    });
  }
}

function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
