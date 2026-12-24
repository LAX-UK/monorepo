import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readData } from "@/lib/data/http/envelope";
import { z } from "zod";

const periodCountsSchema = z.object({
  week: z.number().int().min(0),
  month: z.number().int().min(0),
});

const dayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** What `GET /admin/clients/lax-auctions-summary` answers: "not started", or the counts. */
export const laxAuctionsSummarySchema = z.discriminatedUnion("recordingStarted", [
  z.object({ recordingStarted: z.literal(false) }),
  z.object({
    recordingStarted: z.literal(true),
    /** The day recording started, as an instant. */
    recordedFrom: z.string().min(1),
    /** London calendar dates (YYYY-MM-DD): this week's Monday and this month's 1st. */
    weekStart: dayKeySchema,
    monthStart: dayKeySchema,
    joined: periodCountsSchema,
    existing: periodCountsSchema,
  }),
]);
export type LaxAuctionsSummary = z.infer<typeof laxAuctionsSummarySchema>;

/** The overview's LAX Auctions numbers; throws when the read fails or the viewer may not look. */
export async function getAdminLaxAuctionsSummary(): Promise<LaxAuctionsSummary> {
  const res = await authedServerFetch("/admin/clients/lax-auctions-summary");
  return readData(res, laxAuctionsSummarySchema, {
    context: "GET /admin/clients/lax-auctions-summary",
    notOkMessage: (status) => (status === 403 ? "forbidden" : `Summary unavailable: ${status}`),
  });
}
