import { z } from "zod";

export const adminSaleReadinessBlockerSchema = z.object({
  id: z.string(),
  label: z.string(),
  count: z.number().int().nonnegative().optional(),
  href: z.string(),
});

/**
 * How a live sale is going. Whole numbers; money is whole pence and only present for someone with
 * `finance.read` (the field is absent otherwise, never 0).
 */
export const adminSaleLiveProgressSchema = z.object({
  /** When the first lot closes, while no lot has closed yet; null once lots have closed. */
  firstLotClosesAt: z.string().nullable(),
  /** The lot closing now: its number and how many lots the sale has. Null before the first closes. */
  lot: z
    .object({ number: z.number().int().nonnegative(), of: z.number().int().nonnegative() })
    .nullable(),
  /** Lots sold so far; null until lots have started to close. */
  sold: z.number().int().nonnegative().nullable(),
  bids: z.number().int().nonnegative(),
  /** Approved bidders. */
  bidders: z.number().int().nonnegative(),
  /** Hammer so far, in pence; present only with `finance.read` and once a lot has sold. */
  hammerPence: z.number().int().nonnegative().optional(),
});

export const adminSaleReadinessRowSchema = z.object({
  saleId: z.string(),
  title: z.string(),
  status: z.string(),
  deliveryMode: z.string(),
  /** Where the sale runs; a sale on ATG has no lot setup to finish on LAX. */
  runsOn: z.enum(["lax", "atg"]).default("lax"),
  startTime: z.string().nullable(),
  /** When the sale closes. */
  closesAt: z.string().nullable().default(null),
  /** The sale's department slug (the first of its categories that is a department). */
  department: z.string().nullable().default(null),
  /** The cover picture as a URL a browser can load, never a storage key. */
  coverUrl: z.string().nullable().default(null),
  /** Progress while the sale is live; null otherwise. */
  live: adminSaleLiveProgressSchema.nullable().default(null),
  daysToStart: z.number().int().nullable(),
  lotsTotal: z.number().int().nonnegative(),
  lotsPublished: z.number().int().nonnegative(),
  lotsDraft: z.number().int().nonnegative(),
  lotsMissingPhotos: z.number().int().nonnegative(),
  lotsMissingEstimates: z.number().int().nonnegative(),
  pendingRegistrations: z.number().int().nonnegative(),
  pendingTelephoneBookings: z.number().int().nonnegative(),
  sessionStatus: z.string().nullable(),
  blockers: z.array(adminSaleReadinessBlockerSchema),
  href: z.string(),
  consoleHref: z.string().nullable(),
});

export const adminSaleReadinessQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).optional().default(6),
});

export const adminSaleReadinessResponseSchema = z.object({
  items: z.array(adminSaleReadinessRowSchema),
});

export type AdminSaleLiveProgressDto = z.infer<typeof adminSaleLiveProgressSchema>;
export type AdminSaleReadinessRowDto = z.infer<typeof adminSaleReadinessRowSchema>;
export type AdminSaleReadinessQuery = z.infer<typeof adminSaleReadinessQuerySchema>;
