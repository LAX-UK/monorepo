import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import type { SalePastPlannedEndPayload } from "@auction/domain";
import type { IEmailService } from "@auction/email";
import { type CapabilityRequirement, adminRoutes } from "@auction/types";
import type { IStaffOpsRecipientReader } from "../../interfaces/staff-ops-recipient.reader.js";

/** Staff who run sales, the people who can open the clerk console or end the sale. */
const AUCTION_MANAGE_ACCESS: CapabilityRequirement = "auction.manage";

const TEMPLATE = "sale-past-planned-end-admin-notice";

function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Tells staff who manage auctions, with the ops inbox always copied, that a room sale is past its
 * planned end and still has open lots. Nothing is closed: the email links to the clerk console,
 * where the room is run or the sale ended. Sent once per recipient for the event, and the event is
 * written once per sale.
 */
export async function fanoutSalePastPlannedEnd(options: {
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  emailService: IEmailService;
  adminEmailAddress?: string | undefined;
  webOrigin?: string | undefined;
  eventId: number;
  payload: SalePastPlannedEndPayload;
}): Promise<void> {
  const { payload } = options;
  const base = options.webOrigin?.replace(/\/$/, "") ?? "";
  const vars = {
    saleTitle: payload.saleTitle,
    openLots: payload.openLots,
    saleEndDisplay: formatWhen(new Date(payload.saleEndTime), LONDON_TIME_ZONE, new Date()),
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
