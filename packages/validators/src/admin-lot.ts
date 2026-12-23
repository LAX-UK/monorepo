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

/** Seller-facing explanation sent with a declined withdrawal request. */
export const declineWithdrawalRequestBodySchema = z.object({
  reason: z.string().trim().min(1).max(1000),
});

export const lotIdOnlyParamSchema = z.object({
  lotId: z.string().uuid(),
});
