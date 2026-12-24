import { z } from "zod";
import { bidMoneyAmount, largeBidConfirmationField } from "./bid-amount.js";

export const placeBidSchema = z
  .object({
    lotId: z.string().uuid(),
    amount: bidMoneyAmount,
    maxAutoBidAmount: bidMoneyAmount.optional(),
    autoBidStepAmount: bidMoneyAmount.optional(),
    /** The next bid the bidder was shown when they confirmed (e.g. "110.00"). */
    seenNextBid: z
      .string()
      .regex(/^\d{1,15}(\.\d{1,2})?$/)
      .optional(),
    /** Client-generated id for Meta / GA4 deduplication (optional). */
    marketingEventId: z.string().max(128).optional(),
    /** Token from a "large bid" refusal, sent when the bidder confirms the amount. */
    largeBidConfirmation: largeBidConfirmationField,
  })
  .refine((d) => d.maxAutoBidAmount === undefined || d.maxAutoBidAmount >= d.amount, {
    message: "maxAutoBidAmount must be >= amount",
    path: ["maxAutoBidAmount"],
  });

export type PlaceBidInput = z.infer<typeof placeBidSchema>;
