"use server";

import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { getServerMyWatchlist } from "@/lib/data/http/dashboard.reader";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { revalidatePath } from "next/cache";
import { type ClearEndedResult, clearEndedWatched } from "./clear-ended";

const WATCHLIST = "/users/me/watchlist";

/**
 * Clears the ended lots from the signed-in person's Watching list. It takes no lot ids: the
 * list is read and changed through the person's own session, so it can touch no one else's
 * list and no lot that is still open.
 */
export async function clearEndedWatchedLotsAction(): Promise<ClearEndedResult> {
  return instrumentServerAction("clearEndedWatchedLotsAction", async () => {
    const result = await clearEndedWatched({
      list: async () => {
        try {
          return await getServerMyWatchlist({ sort: "endingSoon", categoryIds: [] });
        } catch {
          return null;
        }
      },
      remove: async (lotId) => {
        const res = await authedServerFetch(`${WATCHLIST}/${encodeURIComponent(lotId)}`, {
          method: "DELETE",
        });
        return res.ok;
      },
    });
    if (result.removed.length > 0) revalidatePath("/watching");
    return result;
  });
}

/** Puts back lots Clear ended just removed, on the signed-in person's own list; the Undo. */
export async function restoreWatchedLotsAction(lotIds: string[]): Promise<{ restored: number }> {
  return instrumentServerAction("restoreWatchedLotsAction", async () => {
    const outcomes = await Promise.all(
      lotIds.slice(0, 500).map(async (lotId) => {
        const res = await authedServerFetch(WATCHLIST, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lotId }),
        });
        return res.ok;
      }),
    );
    revalidatePath("/watching");
    return { restored: outcomes.filter(Boolean).length };
  });
}
