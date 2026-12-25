import { z } from "zod";

const periodCountsSchema = z.object({
  week: z.number().int().min(0),
  month: z.number().int().min(0),
});

const dayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The day recording started, as an instant (the API sends UTC, ending in "Z"). */
const recordedFromSchema = z.string().datetime();

/** What `GET /admin/clients/lax-auctions-recording` answers: whether recording has started. */
export const laxAuctionsRecordingSchema = z.discriminatedUnion("recordingStarted", [
  z.object({ recordingStarted: z.literal(false) }),
  z.object({ recordingStarted: z.literal(true), recordedFrom: recordedFromSchema }),
]);
export type LaxAuctionsRecording = z.infer<typeof laxAuctionsRecordingSchema>;

/** What `GET /admin/clients/lax-auctions-summary` answers: "not started", or the counts. */
export const laxAuctionsSummarySchema = z.discriminatedUnion("recordingStarted", [
  z.object({ recordingStarted: z.literal(false) }),
  z.object({
    recordingStarted: z.literal(true),
    recordedFrom: recordedFromSchema,
    /** London calendar dates (YYYY-MM-DD): this week's Monday and this month's 1st. */
    weekStart: dayKeySchema,
    monthStart: dayKeySchema,
    joined: periodCountsSchema,
    existing: periodCountsSchema,
  }),
]);
export type LaxAuctionsSummary = z.infer<typeof laxAuctionsSummarySchema>;
