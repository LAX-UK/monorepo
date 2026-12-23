import { z } from "zod";

/**
 * Bank refunds: money paid back outside Stripe, straight to the account it came from, asked for
 * by one staff member and approved by another. No body carries a bank account: the destination is
 * the sending account on record for the payment, so every body is strict and an account field is
 * refused rather than ignored.
 */
export const directBankRefundIdParamSchema = z.object({ refundId: z.string().uuid() });
export const bankRefundPaymentIdParamSchema = z.object({ paymentId: z.string().uuid() });

export const requestDirectBankRefundBodySchema = z
  .object({
    paymentId: z.string().uuid(),
    creditNoteDocumentId: z.string().uuid(),
    amountPence: z.number().int().positive().max(100_000_000),
    reason: z.string().trim().min(10).max(1000),
  })
  .strict();
export type RequestDirectBankRefundBody = z.infer<typeof requestDirectBankRefundBodySchema>;

/** Approving needs nothing more than the signed-in second person. */
export const approveDirectBankRefundBodySchema = z.object({}).strict();

/** The day the money left the bank, `YYYY-MM-DD`. */
export const recordDirectBankRefundBodySchema = z
  .object({ paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
  .strict();
export type RecordDirectBankRefundBody = z.infer<typeof recordDirectBankRefundBodySchema>;

/** A mistaken request is taken back by the person who asked or by finance; the reason is kept. */
export const withdrawDirectBankRefundBodySchema = z
  .object({ reason: z.string().trim().min(10).max(1000) })
  .strict();
export type WithdrawDirectBankRefundBody = z.infer<typeof withdrawDirectBankRefundBodySchema>;

const sortCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{2}-?\d{2}-?\d{2}$/);
const accountNumberSchema = z
  .string()
  .trim()
  .regex(/^\d{8}$/);

/** The one place a full account number is typed: recording where a payment's money came from. */
export const recordBankSourceBodySchema = z
  .object({ sortCode: sortCodeSchema, accountNumber: accountNumberSchema })
  .strict();
export type RecordBankSourceBody = z.infer<typeof recordBankSourceBodySchema>;

/**
 * Correcting a sending account that is already on record: the same two fields and a reason. It adds
 * a superseding record (the earlier one stays in the history) and is refused while a refund request
 * is live for the payment.
 */
export const correctBankSourceBodySchema = z
  .object({
    sortCode: sortCodeSchema,
    accountNumber: accountNumberSchema,
    reason: z.string().trim().min(10).max(1000),
  })
  .strict();
export type CorrectBankSourceBody = z.infer<typeof correctBankSourceBodySchema>;

export const eligibleBankRefundQuerySchema = z.object({ paymentId: z.string().uuid() });

export const DIRECT_BANK_REFUND_STATUSES = [
  "requested",
  "approved",
  "recorded",
  "withdrawn",
] as const;
export type DirectBankRefundStatusDto = (typeof DIRECT_BANK_REFUND_STATUSES)[number];

export const directBankRefundListQuerySchema = z.object({
  status: z.enum(DIRECT_BANK_REFUND_STATUSES).optional(),
});

/** An account as every response shows it: sort code and the last four digits, never the number. */
export const maskedBankAccountSchema = z.object({
  sortCode: z.string(),
  accountLast4: z.string(),
});
export type MaskedBankAccount = z.infer<typeof maskedBankAccountSchema>;

const personSchema = z.object({ id: z.string(), name: z.string() });

export const directBankRefundAuditEntrySchema = z.object({
  id: z.number(),
  action: z.enum([
    "requested",
    "approved",
    "withdrawn",
    "refused",
    "recorded_in_books",
    "books_refunded",
    "books_rejected",
    "source_recorded",
    "source_superseded",
  ]),
  actor: personSchema.nullable(),
  /** The refusal's sentence for a `refused` entry; null otherwise. */
  message: z.string().nullable(),
  occurredAt: z.string(),
});
export type DirectBankRefundAuditEntryDto = z.infer<typeof directBankRefundAuditEntrySchema>;

export const directBankRefundSchema = z.object({
  id: z.string().uuid(),
  paymentId: z.string().uuid(),
  creditNoteDocumentId: z.string().uuid(),
  creditNoteReference: z.string(),
  amountPence: z.number().int(),
  reason: z.string(),
  /** Locked to the payment's sending account: the person never picks it. */
  destination: maskedBankAccountSchema,
  /** Who named that sending account and when: the approver is never this person. */
  sourceRecordedBy: personSchema,
  sourceRecordedAt: z.string(),
  status: z.enum(DIRECT_BANK_REFUND_STATUSES),
  requestedBy: personSchema,
  requestedAt: z.string(),
  approvedBy: personSchema.nullable(),
  approvedAt: z.string().nullable(),
  paidOn: z.string().nullable(),
  recordedAt: z.string().nullable(),
  withdrawnBy: personSchema.nullable(),
  withdrawnAt: z.string().nullable(),
  /** What Books answered once the refund was recorded; null until then. */
  books: z
    .object({
      outcome: z.enum(["refunded", "already_refunded", "rejected"]),
      rehearsal: z.boolean(),
      message: z.string().nullable(),
    })
    .nullable(),
  /** For the signed-in viewer: has finance write access AND did not request it. */
  canApprove: z.boolean(),
  /** For the viewer: has finance write access, and the refund is approved and not yet recorded. */
  canRecord: z.boolean(),
  /** For the viewer: finance write access, and the refund is requested or approved (not yet paid). */
  canWithdraw: z.boolean(),
  /** Why the viewer cannot approve it (their own request, or they recorded the account), in words. */
  approveRefusal: z.string().nullable(),
});
export type DirectBankRefundDto = z.infer<typeof directBankRefundSchema>;

export const directBankRefundDetailSchema = directBankRefundSchema.extend({
  audit: z.array(directBankRefundAuditEntrySchema),
});
export type DirectBankRefundDetailDto = z.infer<typeof directBankRefundDetailSchema>;

export const directBankRefundListSchema = z.object({ refunds: z.array(directBankRefundSchema) });
export type DirectBankRefundListDto = z.infer<typeof directBankRefundListSchema>;

/** What the request form shows before anything is asked: the locked destination and the credit note. */
export const eligibleBankRefundSchema = z.object({
  paymentId: z.string().uuid(),
  /** Null when no sending account is on record: a refund cannot be requested. */
  destination: maskedBankAccountSchema.nullable(),
  /** Who recorded that sending account; null when none is on record. */
  sourceRecordedBy: personSchema.nullable(),
  /** What is left on the payment to refund by bank (received, less other refunds and re-invoice). */
  paymentRefundablePence: z.number().int(),
  creditNotes: z.array(
    z.object({
      documentId: z.string().uuid(),
      reference: z.string(),
      grossPence: z.number().int(),
      /** What is still free to refund: the smaller of the credit note's and the payment's remainder. */
      refundablePence: z.number().int(),
      state: z.string(),
      requestable: z.boolean(),
      /** Why not, in words; null when requestable. */
      refusal: z.string().nullable(),
    }),
  ),
  /** Set when the whole payment cannot be refunded by bank (no source account, unknown payment). */
  refusal: z.string().nullable(),
});
export type EligibleBankRefundDto = z.infer<typeof eligibleBankRefundSchema>;

export const bankSourceRecordedSchema = z.object({
  paymentId: z.string().uuid(),
  destination: maskedBankAccountSchema,
  /** `unchanged` when the same account was already on record; `superseded` for a correction. */
  result: z.enum(["recorded", "unchanged", "superseded"]),
});
export type BankSourceRecordedDto = z.infer<typeof bankSourceRecordedSchema>;
