import "server-only";

import type { ScheduledMaximum } from "@/lib/data/dto/dashboard-dtos";
import { authedServerFetch } from "@/lib/data/http/authed-server-fetch";
import { scheduledMaximumSchema } from "@/lib/data/http/dashboard.schema";
import { readJsonBody, readListEnvelope } from "@/lib/data/http/envelope";

/** What reading a lot's waiting maximums came to: the rows, a refusal, or a failure. */
export type LotScheduledMaximumsRead =
  | { kind: "ok"; rows: ScheduledMaximum[] }
  | { kind: "forbidden" }
  | { kind: "error" };

/**
 * The maximums waiting on a lot before it opens, highest first, for staff. The API refuses
 * anyone who does not manage auctions, so a bidder can never read another's maximum; that
 * refusal is told apart from a failure so the page can say which it was.
 */
export async function getServerLotScheduledMaximums(
  lotId: string,
): Promise<LotScheduledMaximumsRead> {
  try {
    const res = await authedServerFetch(`/lots/${encodeURIComponent(lotId)}/scheduled-maximums`);
    if (res.status === 403) return { kind: "forbidden" };
    if (!res.ok) return { kind: "error" };
    const body = await readJsonBody(res);
    const { rows } = readListEnvelope(
      body,
      scheduledMaximumSchema,
      `GET /lots/${lotId}/scheduled-maximums`,
    );
    return { kind: "ok", rows };
  } catch {
    return { kind: "error" };
  }
}
