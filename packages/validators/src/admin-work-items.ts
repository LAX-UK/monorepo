import { z } from "zod";

export const adminWorkItemKindSchema = z.enum([
  "payment_manual_review",
  "payment_capture_blocked",
  "payment_money_unapplied",
  "sold_lot_without_invoice",
  "payment_overdue",
  "aml_screening",
  "sof_case",
  "submission_review",
  "condition_report",
  "lot_fulfilment",
  "sale_registration",
  "telephone_booking",
  "legal_entity_kyb",
  "lot_withdrawal",
  "lot_draft_past_start",
  "unsold_lot_choice",
  "unsold_choice_follow_up",
  "unsold_choice_lapsed",
  "marketing_enquiry",
  "purchase_problem",
  "deletion_hold",
  "register_lot_mismatch",
  "reoffer_no_reply",
  "reoffer_ready",
  "reoffer_decision",
  "reoffer_accepted",
  "seller_payout_held",
  "atg_sale_attention",
]);

export const adminWorkItemDomainSchema = z.enum([
  "finance",
  "compliance",
  "catalogue",
  "saleroom",
  "fulfilment",
  "clients",
]);

export const adminWorkItemSeveritySchema = z.enum(["critical", "high", "medium", "low"]);

export const adminWorkItemActionSchema = z.enum([
  "start_review",
  "reject",
  "assign_to_me",
  "mark_in_progress",
  "decline",
  "capture",
  "refund",
  "reinstate_payment",
  "mark_handled",
  "approve_registration",
  "reject_registration",
  "confirm_telephone",
  "assign_clerk",
  "release_fulfilment",
  "ready_for_collection",
  "delivered",
]);

/** What staff need to release or refund a payment held for manual review, as the page shows it. */
export const adminWorkItemHeldPaymentSchema = z.object({
  lotTitle: z.string(),
  winner: z.string(),
  /** The invoice total, in pounds. */
  amount: z.string(),
  /** What a refund may still return, in pounds. */
  refundableAmount: z.string(),
  /** Money was taken, so there is something to refund. */
  moneyHeld: z.boolean(),
  manualReviewReason: z.string().nullable(),
  /** Above what an online payment takes: finance records the bank transfer instead. */
  overOnlineLimit: z.boolean(),
});

export const adminWorkItemSchema = z.object({
  id: z.string(),
  kind: adminWorkItemKindSchema,
  domain: adminWorkItemDomainSchema,
  title: z.string(),
  subtitle: z.string().nullable(),
  /** Something to read before acting, such as a payment the money may belong to. */
  hint: z.string().nullable().optional(),
  href: z.string(),
  /** Where the sale is re-invoiced, for money taken on a payment a buyer default cancelled. */
  reinvoiceHref: z.string().nullable().optional(),
  saleId: z.string().nullable(),
  createdAt: z.string(),
  sourceUpdatedAt: z.string(),
  dueAt: z.string().nullable(),
  severity: adminWorkItemSeveritySchema,
  assignedToUserId: z.string().nullable(),
  /** Set on payments held for manual review. */
  heldPayment: adminWorkItemHeldPaymentSchema.nullable().optional(),
  actions: z.array(adminWorkItemActionSchema),
});

export const adminWorkItemsAssignmentFilterSchema = z.enum(["mine", "unassigned", "all"]);

export const adminWorkItemsQuerySchema = z.object({
  domain: adminWorkItemDomainSchema.optional(),
  assignment: adminWorkItemsAssignmentFilterSchema.optional().default("all"),
  urgentOnly: z
    .union([z.literal("true"), z.literal("false"), z.boolean()])
    .optional()
    .transform((v) => v === true || v === "true"),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  cursor: z.string().optional(),
});

export const adminWorkItemsResponseSchema = z.object({
  items: z.array(adminWorkItemSchema),
  nextCursor: z.string().nullable(),
  counts: z.object({
    total: z.number().int().nonnegative(),
    urgent: z.number().int().nonnegative(),
    byDomain: z.record(adminWorkItemDomainSchema, z.number().int().nonnegative()),
    /** Items past their due time, by domain, counted over the whole list rather than a page. */
    overdueByDomain: z.record(adminWorkItemDomainSchema, z.number().int().nonnegative()).optional(),
  }),
});

export type AdminWorkItemKindDto = z.infer<typeof adminWorkItemKindSchema>;
export type AdminWorkItemDomainDto = z.infer<typeof adminWorkItemDomainSchema>;
export type AdminWorkItemSeverityDto = z.infer<typeof adminWorkItemSeveritySchema>;
export type AdminWorkItemActionDto = z.infer<typeof adminWorkItemActionSchema>;
export type AdminWorkItemHeldPaymentDto = z.infer<typeof adminWorkItemHeldPaymentSchema>;
export type AdminWorkItemDto = z.infer<typeof adminWorkItemSchema>;
export type AdminWorkItemsQuery = z.infer<typeof adminWorkItemsQuerySchema>;
export type AdminWorkItemsResponseDto = z.infer<typeof adminWorkItemsResponseSchema>;
