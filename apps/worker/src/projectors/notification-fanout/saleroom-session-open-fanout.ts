import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import type { IEmailService } from "@auction/email";
import { type CapabilityRequirement, adminRoutes } from "@auction/types";
import type { IStaffOpsRecipientReader } from "../../interfaces/staff-ops-recipient.reader.js";
import type { SaleroomSessionLeftOpenPayload } from "../../saleroom/saleroom-session-open-alerts.js";

/** Staff who run sales, the people who can close a room session left open. */
const AUCTION_MANAGE_ACCESS: CapabilityRequirement = "auction.manage";

const TEMPLATE = "saleroom-session-open-admin-notice";

function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Tells staff who manage auctions, with the ops inbox always copied, that a saleroom session has
 * been left open. Nothing is closed: the email links to the clerk console, where the session is
 * closed with the usual button. Sent once per recipient for the event, and the event is written
 * once a day per session.
 */
export async function fanoutSaleroomSessionLeftOpen(options: {
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  emailService: IEmailService;
  adminEmailAddress?: string | undefined;
  webOrigin?: string | undefined;
  eventId: number;
  sessionId: string;
  payload: SaleroomSessionLeftOpenPayload;
}): Promise<void> {
  const { payload } = options;
  const base = options.webOrigin?.replace(/\/$/, "") ?? "";
  const vars = {
    saleTitle: payload.saleTitle,
    idleHours: payload.idleHours,
    saleEndDisplay: formatWhen(new Date(payload.saleEndTime), LONDON_TIME_ZONE, new Date()),
    sessionStatus: payload.status,
    consoleUrl: `${base}${adminRoutes.saleroom.console(payload.saleId)}`,
  };
  const staff = await options.staffOpsRecipientReader.listRecipients(AUCTION_MANAGE_ACCESS);
  for (const s of staff) {
    await options.emailService.enqueue({
      template: TEMPLATE,
      to: s.email,
      userId: s.id,
      vars: { ...vars, recipientFirstName: s.firstName ?? "Team" },
      category: "transactional",
      idempotencyKey: `${TEMPLATE}:${options.eventId}:ops:${s.id}`,
    });
  }
  // The ops inbox is always told, once: skipped only when a staff recipient already has it.
  const opsInbox = options.adminEmailAddress;
  if (opsInbox && !staff.some((s) => sameEmail(s.email, opsInbox))) {
    await options.emailService.enqueue({
      template: TEMPLATE,
      to: opsInbox,
      recipientResolution: "snapshot",
      vars: { ...vars, recipientFirstName: "Ops Team" },
      category: "transactional",
      idempotencyKey: `${TEMPLATE}:${options.eventId}:admin`,
    });
  }
}
