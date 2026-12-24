import { z } from "zod";
import { coercedBidMoneyAmount, largeBidConfirmationField } from "../bid-amount.js";
import { staffBidIdempotencyKeySchema } from "../paddle.js";

/** Why a lot is withdrawn: required whenever staff withdraw a lot, whichever route they use. */
export const withdrawalReasonSchema = z
  .string()
  .trim()
  .min(1, "Enter a reason for withdrawing")
  .max(500);

export const cancelLotBodySchema = z.object({
  reason: withdrawalReasonSchema,
});

/** Exact phrase staff must type to confirm lot soft-delete (case-sensitive). */
export function lotDeleteConfirmationPhrase(title: string): string {
  return `DELETE ${title}`;
}

export const deleteLotBodySchema = z.object({
  confirmationPhrase: z.string().min(1).max(500),
});

/** Exact phrase staff must type to confirm bulk lot soft-delete (case-sensitive). */
export function bulkLotDeleteConfirmationPhrase(count: number): string {
  return `DELETE ${count} DRAFT LOTS`;
}

/** Dedupes bulk ids while preserving first-seen order. */
export const bulkIdListSchema = z
  .array(z.string().uuid())
  .min(1)
  .max(50)
  .transform((ids) => [...new Set(ids)]);

export const bulkLotsBodySchema = z
  .object({
    ids: bulkIdListSchema,
    op: z.enum(["publish", "cancel", "soft_delete"]),
    reason: z.string().trim().max(500).optional(),
    confirmationPhrase: z.string().min(1).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.op === "cancel" && !withdrawalReasonSchema.safeParse(data.reason ?? "").success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a reason for withdrawing",
        path: ["reason"],
      });
    }
    if (data.op === "soft_delete" && !data.confirmationPhrase?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "confirmationPhrase is required for soft_delete",
        path: ["confirmationPhrase"],
      });
    }
  });

export const scheduleAbsenteeBidBodySchema = z.object({
  buyerLegalEntityId: z.string().uuid(),
  maxAmount: coercedBidMoneyAmount,
  largeBidConfirmation: largeBidConfirmationField,
});

export type ScheduleAbsenteeBidBody = z.infer<typeof scheduleAbsenteeBidBodySchema>;

export const adminTelephonePlaceBidBodySchema = z.object({
  lotId: z.string().uuid(),
  buyerUserId: z.string().min(1).max(191),
  buyerLegalEntityId: z.string().uuid(),
  amount: coercedBidMoneyAmount,
  maxAutoBidAmount: coercedBidMoneyAmount.optional(),
  largeBidConfirmation: largeBidConfirmationField,
  telephoneBookingId: z.string().uuid().optional(),
  idempotencyKey: staffBidIdempotencyKeySchema.optional(),
});

export type AdminTelephonePlaceBidBody = z.infer<typeof adminTelephonePlaceBidBodySchema>;
