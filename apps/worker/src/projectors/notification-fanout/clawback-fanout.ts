import type { IEmailService } from "@auction/email";
import { z } from "zod";
import type { INotificationFanoutReader } from "../../interfaces/notification-fanout.reader.js";
import type { IStaffOpsRecipientReader } from "../../interfaces/staff-ops-recipient.reader.js";
import {
  type SellerMoneyPayload,
  listStaffAlertTargets,
  sellerPayoutsUrlFor,
} from "./notification-fanout-helpers.js";

const clawbackPayloadSchema = z.object({
  legalEntityId: z.string().min(1),
  netAmount: z.string().min(1),
  currency: z.string().min(1),
});

export async function fanoutPayoutClawbackRequired(options: {
  notificationFanoutReader: INotificationFanoutReader;
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  emailService: IEmailService;
  adminPayoutsUrl: string;
  adminEmailAddress?: string | undefined;
  eventId: number;
  payoutId: string;
  payload: SellerMoneyPayload;
}) {
  // A notice that names no amount or currency is worse than none: refuse it, so the projector's
  // failure recorder alerts instead of staff and sellers reading "undefined 0.00".
  const parsed = clawbackPayloadSchema.safeParse(options.payload);
  if (!parsed.success) {
    throw new Error(`payout.clawback_required event ${options.eventId} has an invalid payload`);
  }
  const { legalEntityId, netAmount, currency } = parsed.data;
  const name = await options.notificationFanoutReader.getEntityDisplayName(legalEntityId);
  const recipients = await options.notificationFanoutReader.listEntityRecipients(legalEntityId);
  for (const recipient of recipients) {
    await options.emailService.enqueue({
      template: "payout-clawback-required-notice",
      to: recipient.email,
      userId: recipient.userId,
      vars: {
        audience: "seller",
        recipientFirstName: recipient.firstName,
        entityName: name,
        payoutId: options.payoutId,
        netAmount: netAmount,
        currency,
        payoutsUrl: sellerPayoutsUrlFor(options.adminPayoutsUrl),
      },
      category: "transactional",
      idempotencyKey: `payout-clawback-required-notice:${options.eventId}:${recipient.userId}`,
    });
  }
  const staffTargets = await listStaffAlertTargets(
    options.staffOpsRecipientReader,
    options.adminEmailAddress,
  );
  for (const target of staffTargets) {
    await options.emailService.enqueue({
      template: "payout-clawback-required-notice",
      to: target.to,
      ...(target.userId ? { userId: target.userId } : {}),
      ...(target.snapshot ? { recipientResolution: "snapshot" as const } : {}),
      vars: {
        audience: "staff",
        recipientFirstName: target.firstName,
        entityName: name,
        payoutId: options.payoutId,
        netAmount: netAmount,
        currency,
        payoutsUrl: options.adminPayoutsUrl,
      },
      category: "transactional",
      idempotencyKey: `payout-clawback-required-notice:${options.eventId}:${target.keySuffix}`,
    });
  }
}
