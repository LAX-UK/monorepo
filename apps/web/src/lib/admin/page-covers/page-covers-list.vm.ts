import { pageCoverPictureIssue } from "@auction/domain";
import type { AdminPageCover, PageCoverKey } from "@auction/types";
import { PAGE_COVER_PAGES, type PageCoverPage, pageCoverFormPath } from "./page-cover-pages";

/** One row of the Page pictures list: a page and the picture staff chose for it, if any. */
export type PageCoverRow = {
  page: PageCoverPage;
  pick: AdminPageCover | null;
};

export const LOOK_NAME = { photo: "Photo cover", object: "Object cover" } as const;

/** Every content page in order, each with its chosen picture or none. */
export function toPageCoverRows(
  covers: Partial<Record<PageCoverKey, AdminPageCover>> | null,
): PageCoverRow[] {
  return PAGE_COVER_PAGES.map((page) => ({ page, pick: covers?.[page.key] ?? null }));
}

/** Where a row opens: the page's own picture form. */
export function pageCoverHref(row: PageCoverRow): string {
  return pageCoverFormPath(row.page.key);
}

/** What a page shows, in words, for the list's Picture column. */
export function pictureSummary(row: PageCoverRow): { primary: string; secondary: string | null } {
  if (!row.pick) return { primary: `Shows ${row.page.automatic}`, secondary: null };
  return {
    primary: LOOK_NAME[row.pick.look],
    secondary: `${row.pick.width} × ${row.pick.height}px`,
  };
}

export type PageCoverStatus = { label: string; tone: "success" | "warning" | "neutral" };

/**
 * Where a page stands: a picture is chosen, the picture is too narrow for the look chosen, or
 * nothing is chosen and the page shows its automatic cover.
 */
export function pageCoverStatus(row: PageCoverRow): PageCoverStatus {
  if (!row.pick) return { label: "Automatic", tone: "neutral" };
  if (pageCoverPictureIssue(row.pick.look, row.pick.width)) {
    return { label: "Narrow picture", tone: "warning" };
  }
  return { label: "Picture chosen", tone: "success" };
}
