import { parseMoneyToMinorUnits } from "@auction/domain";
import { z } from "zod";

/** A reason for a ceiling change: 3 to 500 characters, the same bounds as a staff role change. */
const reason = z
  .string({ required_error: "Enter a reason for the change." })
  .trim()
  .min(3, "Enter a reason of at least 3 characters.")
  .max(500, "Keep the reason to 500 characters or fewer.");

/**
 * An amount in pounds with at most two decimals. The upper bound is not checked here: a figure above
 * the technical maximum is refused by the rules with `ceiling_above_maximum`, which names the maximum.
 */
const amount = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,2})?$/, "Enter an amount in pounds, with at most two decimals.")
  .refine((value) => parseMoneyToMinorUnits(value) > 0n, "Enter an amount above zero.");

/** `PUT /admin/lots/:lotId/bid-ceiling` and `PUT /admin/sales/:saleId/bid-ceiling`. `null` clears the override. */
export const bidCeilingOverrideBodySchema = z
  .object({ ceiling: amount.nullable(), reason })
  .strict();
export type BidCeilingOverrideBody = z.infer<typeof bidCeilingOverrideBodySchema>;

/** `PUT /admin/settings/bidding/ceiling`: the platform default always has a value. */
export const bidCeilingDefaultBodySchema = z.object({ ceiling: amount, reason }).strict();
export type BidCeilingDefaultBody = z.infer<typeof bidCeilingDefaultBodySchema>;

/** What a ceiling reads as for the staff screens (money strings in pounds, two decimals). */
export const bidCeilingViewSchema = z.object({
  /** The override stored on this lot or sale; null when none. For the platform, the stored default. */
  override: z.string().nullable(),
  /** The ceiling that applies to this lot or sale now. */
  effective: z.string(),
  /** What an override replaces: the platform default (sale) or the larger of it and the sale's (lot). */
  inherited: z.string(),
  platformDefault: z.string(),
  /** The most a ceiling can ever be. */
  maximum: z.string(),
});
export type BidCeilingView = z.infer<typeof bidCeilingViewSchema>;
