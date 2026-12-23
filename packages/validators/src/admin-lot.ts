import { z } from "zod";

export const adminLotBrowseQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  sellerLegalEntityId: z.string().uuid().optional(),
  categoryIds: z
    .string()
    .optional()
    .transform((v) =>
      v
        ? v
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
    )
    .pipe(z.array(z.string().uuid()).max(8).optional()),
  artistId: z.string().uuid().optional(),
  state: z.enum(["available", "returned", "all"]).optional().default("available"),
  excludeSaleId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(25).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const attachLotToSaleBodySchema = z.object({
  via: z.enum(["attach_endpoint", "wizard"]).optional().default("attach_endpoint"),
});

/** `POST /sales/:id/lots/use-sale-premium`: the lots to put back on their sale's premium. */
export const useSalePremiumForLotsBodySchema = z.object({
  lotIds: z.array(z.string().uuid()).min(1).max(500),
});

export const returnLotToInventoryBodySchema = z.object({
  reason: z.string().trim().min(1).max(500),
  confirmVoided: z.boolean().optional(),
  notifyBidders: z.boolean().optional(),
});

/** Staff mark a won lot as a buyer default, and say where the lot goes. */
export const recordBuyerDefaultBodySchema = z.object({
  outcome: z.enum(["returned_to_inventory", "offered_to_underbidder"]),
  reason: z.string().trim().min(1).max(1000),
  restrictBidding: z.boolean().default(false),
});
export type RecordBuyerDefaultBody = z.infer<typeof recordBuyerDefaultBodySchema>;

/** What the Buyer default dialog needs to know before staff confirm. */
export const buyerDefaultFactsSchema = z.object({
  /** The buyer's payment is held for checks with no money received: a default cancels it. */
  cancelsHeldPayment: z.boolean(),
});
export type BuyerDefaultFacts = z.infer<typeof buyerDefaultFactsSchema>;

/** A Bid invoice named in the path. */
export const invoiceIdParamSchema = z.object({ invoiceId: z.string().uuid() });

/** Staff raise a new invoice for a sale whose invoice a credit note cancelled. */
export const reinvoiceBodySchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});
export type ReinvoiceBody = z.infer<typeof reinvoiceBodySchema>;

export const REINVOICE_NOT_AVAILABLE_CODES = [
  "not_cancelled",
  "not_credited",
  "partly_credited",
  "lot_returned_to_inventory",
  "offer_open",
  "sold_again",
  "sold_on_atg",
  "artwork_offered_elsewhere",
  "money_paused",
] as const;

/**
 * Where the Re-invoice action stands for one credited invoice, for the buyer default card:
 * available, not available (with the reason in plain words), or done (a new invoice follows it).
 * `canAct` is whether the signed-in person holds the finance access the action needs.
 */
export const reinvoiceStatusSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("available"),
    canAct: z.boolean(),
    invoiceId: z.string().uuid(),
    creditedInvoiceNumber: z.string().nullable(),
    lotTitle: z.string(),
    buyerAccountName: z.string().nullable(),
    totalMinor: z.number().int().nonnegative(),
  }),
  z.object({
    state: z.literal("not_available"),
    canAct: z.boolean(),
    invoiceId: z.string().uuid(),
    code: z.enum(REINVOICE_NOT_AVAILABLE_CODES),
    reason: z.string(),
  }),
  z.object({
    state: z.literal("done"),
    canAct: z.boolean(),
    invoiceId: z.string().uuid(),
    newInvoiceId: z.string().uuid(),
    newInvoiceNumber: z.string().nullable(),
  }),
]);
export type ReinvoiceStatus = z.infer<typeof reinvoiceStatusSchema>;

/** What a successful Re-invoice answers with. */
export const reinvoiceResultSchema = z.object({
  newInvoiceId: z.string().uuid(),
  lotId: z.string().uuid(),
  totalMinor: z.number().int().positive(),
});
export type ReinvoiceResult = z.infer<typeof reinvoiceResultSchema>;

/** Seller-facing explanation sent with a declined withdrawal request. */
export const declineWithdrawalRequestBodySchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

export const lotIdOnlyParamSchema = z.object({
  lotId: z.string().uuid(),
});
