import "server-only";

import type { ScheduledMaximum } from "@/lib/data/dto/dashboard-dtos";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { scheduledMaximumSchema } from "@/lib/data/http/dashboard.schema";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";

/**
 * The maximums waiting on a lot before it opens, highest first, for staff. The API refuses
 * anyone who does not manage auctions, so a bidder can never read another's maximum.
 */
export async function getServerLotScheduledMaximums(lotId: string): Promise<ScheduledMaximum[]> {
  const res = await authedServerFetch(`/lots/${encodeURIComponent(lotId)}/scheduled-maximums`);
  if (!res.ok) throw new Error(`Failed to load scheduled maximums: ${res.status}`);
  const body = await readJsonBody(res);
  return readListEnvelope(body, scheduledMaximumSchema, `GET /lots/${lotId}/scheduled-maximums`)
    .rows;
}
