import type { AdminPageCover, PageCoverKey } from "@auction/types";
import { PAGE_COVER_PAGES, type PageCoverPage } from "./page-cover-pages";

/** One row of the Page pictures list: a page and the picture staff chose for it, if any. */
export type PageCoverRow = {
  page: PageCoverPage;
  pick: AdminPageCover | null;
};

export const PAGE_PICTURES_PATH = "/admin/settings/page-pictures";

export const LOOK_NAME = { photo: "Photo cover", object: "Object cover" } as const;

/** Every content page in order, each with its chosen picture or none. */
export function toPageCoverRows(
  covers: Partial<Record<PageCoverKey, AdminPageCover>> | null,
): PageCoverRow[] {
  return PAGE_COVER_PAGES.map((page) => ({ page, pick: covers?.[page.key] ?? null }));
}

/** Where a row opens: the page's own picture form. */
export function pageCoverHref(row: PageCoverRow): string {
  return `${PAGE_PICTURES_PATH}/${row.page.key}`;
}

/** What a page shows, in words, for the list's Picture column. */
export function pictureSummary(row: PageCoverRow): { primary: string; secondary: string | null } {
  if (!row.pick) return { primary: "Automatic", secondary: `Shows ${row.page.automatic}` };
  return {
    primary: LOOK_NAME[row.pick.look],
    secondary: `${row.pick.width} × ${row.pick.height}px`,
  };
}
