import { STAFF_SALE_BUCKETS } from "@auction/domain";
import { saleDeliveryModes, saleStatuses } from "@auction/types";
import { z } from "zod";
import { saleSettlementStatuses } from "../sale-settlement.js";

export const listSalesQuerySchema = z.object({
  status: z.enum(saleStatuses).optional(),
  statuses: z
    .string()
    .optional()
    .transform((s) => {
      if (!s?.trim()) return undefined;
      return s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean) as (typeof saleStatuses)[number][];
    })
    .refine((arr) => arr == null || arr.every((x) => saleStatuses.includes(x)), {
      message: "Invalid sale status in statuses",
    }),
  /** Case-insensitive title search (admin / staff catalogue views). */
  q: z.string().trim().max(200).optional(),
  deliveryMode: z.enum(saleDeliveryModes).optional(),
  /** Ended sales only — settled when all sold lots have captured/refunded payments. */
  settlementStatus: z.enum(saleSettlementStatuses).optional(),
  categoryId: z.string().uuid().optional(),
  categoryIds: z
    .string()
    .optional()
    .transform((s) => {
      if (!s?.trim()) return undefined;
      return s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    })
    .refine((arr) => arr == null || arr.every((x) => z.string().uuid().safeParse(x).success), {
      message: "Invalid category ID in categoryIds",
    }),
  /** Sales filed under these departments (top-level categories), at any depth. */
  departmentIds: z
    .string()
    .optional()
    .transform((s) => {
      if (!s?.trim()) return undefined;
      return [
        ...new Set(
          s
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
    })
    .refine((arr) => arr == null || arr.every((x) => z.string().uuid().safeParse(x).success), {
      message: "Invalid department ID in departmentIds",
    }),
  sort: z
    .enum(["createdDesc", "createdAsc", "startAsc", "startDesc", "endAsc", "endDesc"])
    .optional()
    .default("createdDesc"),
  /** Staff only: the sales in one bucket of the staff state rule (ignored for everyone else). */
  staffState: z.enum(STAFF_SALE_BUCKETS).optional(),
  /** Staff only: exactly these sales (ignored for everyone else). */
  ids: z
    .string()
    .optional()
    .transform((s) => {
      if (!s?.trim()) return undefined;
      return [
        ...new Set(
          s
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ];
    })
    .refine(
      (arr) =>
        arr == null ||
        (arr.length <= 100 && arr.every((x) => z.string().uuid().safeParse(x).success)),
      { message: "Invalid sale ID in ids" },
    ),
  /** Draft sales missing lots, schedule, or onsite venue (admin setup lens). */
  needsSetup: z.enum(["1"]).optional(),
  /**
   * Leave out sales flagged as test. The public never sees them anyway; this is for the public
   * pages a signed-in staff member also opens (Results), where staff would otherwise see them.
   */
  excludeTest: z.enum(["1"]).optional(),
  /** Only the sales pinned to the home page, in pin order (at most 3). Public like the rest of the list. */
  pinned: z.enum(["1"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export const saleIdParamSchema = z.object({
  id: z.string().uuid(),
});

/** Saleroom paginated lots — matches API `ListLotsSort` mapping. */
export const listSaleLotsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(48).optional().default(40),
  offset: z.coerce.number().int().min(0).optional().default(0),
  sort: z.enum(["lot", "priceAsc", "priceDesc", "endingAsc"]).optional().default("lot"),
});

export type ListSaleLotsQuery = z.infer<typeof listSaleLotsQuerySchema>;

export const listSaleBiddersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export type ListSaleBiddersQuery = z.infer<typeof listSaleBiddersQuerySchema>;

export const saleLotIdParamSchema = z.object({
  id: z.string().uuid(),
  lotId: z.string().uuid(),
});
