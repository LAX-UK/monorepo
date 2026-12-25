import "server-only";

import {
  type ClientsListSearchParams,
  buildClientsListPageModel,
} from "@/lib/admin/people/build-clients-list-page-model";
import type { LaxAuctionsRecording } from "@/lib/admin/people/lax-auctions-clients";
import { getAdminLaxAuctionsRecording } from "@/lib/data/http/admin-lax-auctions-summary.server";
import { getAdminUserList } from "@/lib/data/http/admin-users.reader";
import { EMPTY_ADMIN_USER_LIST_SUMMARY } from "@/lib/data/http/admin-users.shared";

/**
 * The page already requires `USERS_DIRECTORY_ACCESS`, so whoever gets here may see LAX Auctions
 * once recording has started. Reads the light recording endpoint (never the summary, whose four
 * counts the list has no use for); a failed read hides the LAX Auctions parts and keeps the list.
 */
async function readLaxAuctions(): Promise<LaxAuctionsRecording | null> {
  try {
    const recording = await getAdminLaxAuctionsRecording();
    return recording.recordingStarted ? { recordedFrom: recording.recordedFrom } : null;
  } catch {
    return null;
  }
}

export async function loadAdminClientsListPage(sp: ClientsListSearchParams) {
  const model = buildClientsListPageModel(sp);
  const laxAuctionsRead = readLaxAuctions();

  try {
    const [page, laxAuctions] = await Promise.all([
      getAdminUserList(model.listQueryParams),
      laxAuctionsRead,
    ]);
    return {
      laxAuctions,
      model,
      rows: page.rows,
      summary: page.summary,
      total: page.total,
      hasNextPage: page.hasNextPage,
      loadError: null as string | null,
      pagination:
        page.total > 0 && (model.query.offset > 0 || page.hasNextPage)
          ? {
              offset: model.query.offset,
              limit: model.query.limit,
              countOnPage: page.rows.length,
              total: page.total,
              prevHref:
                model.query.offset > 0
                  ? model.buildPaginationHref({
                      offset: Math.max(0, model.query.offset - model.query.limit),
                    })
                  : null,
              nextHref: page.hasNextPage
                ? model.buildPaginationHref({
                    offset: model.query.offset + model.query.limit,
                  })
                : null,
            }
          : null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load clients.";
    return {
      laxAuctions: await laxAuctionsRead,
      model,
      rows: [],
      summary: EMPTY_ADMIN_USER_LIST_SUMMARY,
      total: 0,
      hasNextPage: false,
      loadError: message === "forbidden" ? "Access denied" : message,
      pagination: null,
    };
  }
}
