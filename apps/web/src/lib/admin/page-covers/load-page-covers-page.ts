import "server-only";

import { getServerAdminPageCovers } from "@/lib/data/http/admin-page-covers.server";
import type { AdminPageCover, PageCoverKey } from "@auction/types";

export type PageCoversPageData =
  | { covers: Partial<Record<PageCoverKey, AdminPageCover>>; loadError: null }
  | { covers: null; loadError: string };

/** The content pages' chosen pictures, or what to tell staff when lax bid did not answer. */
export async function loadPageCoversPage(): Promise<PageCoversPageData> {
  const load = await getServerAdminPageCovers();
  if (!load.ok)
    return { covers: null, loadError: "lax bid did not answer. Try again in a moment." };
  return {
    covers: Object.fromEntries(load.covers.map((cover) => [cover.pageKey, cover])),
    loadError: null,
  };
}
