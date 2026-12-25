import "server-only";

import {
  type LaxAuctionsRecording,
  type LaxAuctionsSummary,
  laxAuctionsRecordingSchema,
  laxAuctionsSummarySchema,
} from "@/lib/data/http/admin-lax-auctions-summary.schema";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { readData } from "@/lib/data/http/envelope";
import { cache } from "react";

/** The overview's LAX Auctions numbers; throws when the read fails or the viewer may not look. */
export async function getAdminLaxAuctionsSummary(): Promise<LaxAuctionsSummary> {
  const res = await authedServerFetch("/admin/clients/lax-auctions-summary");
  return readData(res, laxAuctionsSummarySchema, {
    context: "GET /admin/clients/lax-auctions-summary",
    notOkMessage: (status) => (status === 403 ? "forbidden" : `Summary unavailable: ${status}`),
  });
}

/**
 * Whether recording has started, and from when, without the four counts. For screens that only
 * need the start date. Throws when the read fails or the viewer may not look.
 */
export const getAdminLaxAuctionsRecording = cache(async (): Promise<LaxAuctionsRecording> => {
  const res = await authedServerFetch("/admin/clients/lax-auctions-recording");
  return readData(res, laxAuctionsRecordingSchema, {
    context: "GET /admin/clients/lax-auctions-recording",
    notOkMessage: (status) => (status === 403 ? "forbidden" : `Recording unavailable: ${status}`),
  });
});
