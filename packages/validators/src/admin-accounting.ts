import { ACCOUNTING_QUEUE_TABS } from "@auction/types";
import { z } from "zod";

/**
 * A LAX accounting reference as `laxReference` builds it: `LAX-<PRODUCT>-<KIND>-<source id>`.
 * Trimmed; only the characters a real reference can hold, so the search cannot carry anything else
 * to the query. An empty search clears the filter (handled by the caller, which omits the param).
 */
export const adminAccountingReferenceSchema = z
  .string()
  .trim()
  .min(5)
  .max(128)
  .regex(/^LAX-[A-Za-z0-9-]+$/, "Enter a lax reference, e.g. LAX-BID-INV-….");

/**
 * Finance › Accounting: one tab, an optional reference, a page of documents. The company is not a
 * parameter: the staff app the request came through fixes it.
 */
export const adminAccountingQueueQuerySchema = z.object({
  tab: z.enum(ACCOUNTING_QUEUE_TABS).default("needs_person"),
  reference: adminAccountingReferenceSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(50_000).default(0),
});
export type AdminAccountingQueueQuery = z.infer<typeof adminAccountingQueueQuerySchema>;

export const adminAccountingDocumentIdParamSchema = z.object({
  id: z.string().uuid(),
});

/** "Book on today's date": the day the person confirmed, so nothing is booked on another one. */
export const adminAccountingBookTodaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
