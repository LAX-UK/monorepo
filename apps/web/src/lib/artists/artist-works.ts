import type { Lot } from "@auction/types";

export type ArtistWorksTab = "all" | "on-sale" | "results";

export type ArtistWorks = {
  /** Lots open for bidding or scheduled to open, ending soonest first. */
  onSale: Lot[];
  /**
   * Every ended lot, newest ended first: sold, unsold and those whose result is still pending
   * (the winner has not paid and the lot is being offered on).
   */
  results: Lot[];
};

/** Works shown per page of a tab, a multiple of the grid's columns at every width. */
export const ARTIST_WORKS_PAGE_SIZE = 24;

function endedAt(lot: Lot): number {
  return new Date(lot.endTime).getTime() || 0;
}

/**
 * Whether a lot is a past result. ATG lots can stay stored as "draft" after their auction has
 * closed; the API then only tags them with `atgSaleState: "ended"` / `atgClosed`.
 */
export function isArtistWorkResult(lot: Lot): boolean {
  return lot.status === "ended" || lot.atgSaleState === "ended" || lot.atgClosed === true;
}

/**
 * Splits the artist's public lots, which the page loads as every lot the directory counts, into
 * what is on sale and the past results. An ended lot is a result whatever its outcome: a pending
 * one shows the state the lot card gives it, so the All tab holds exactly the lots counted on the
 * artist's directory card. A lot of a closed ATG sale is a result too; anything else (an upcoming lot of a live ATG sale,
 * say) is on sale. A lot returned twice is counted once.
 */
export function splitArtistWorks(lots: readonly Lot[]): ArtistWorks {
  const onSale: Lot[] = [];
  const results: Lot[] = [];
  const seen = new Set<string>();
  for (const lot of lots) {
    if (seen.has(lot.id)) continue;
    seen.add(lot.id);
    if (isArtistWorkResult(lot)) results.push(lot);
    else onSale.push(lot);
  }
  results.sort((a, b) => endedAt(b) - endedAt(a));
  return { onSale, results };
}

/** On-sale lots first, then the past results, each group in its own order. */
export function allArtistWorks(works: ArtistWorks): Lot[] {
  return [...works.onSale, ...works.results];
}

/** The page named by `?page=`: a whole number from 1, anything else is the first page. */
export function parseArtistWorksPage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return 1;
  const page = Number.parseInt(raw, 10);
  return page >= 1 ? page : 1;
}

/** One page of a tab's lots; a page past the end is the last page. */
export function artistWorksPageOf(
  lots: readonly Lot[],
  page: number,
  pageSize: number = ARTIST_WORKS_PAGE_SIZE,
): { lots: Lot[]; page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(lots.length / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  return {
    lots: lots.slice((current - 1) * pageSize, current * pageSize),
    page: current,
    totalPages,
  };
}

/** The address of a tab's page on the artist page; page 1 of "All" is the bare profile path. */
export function artistWorksHref(profilePath: string, tab: ArtistWorksTab, page = 1): string {
  const params = new URLSearchParams();
  if (tab !== "all") params.set("tab", tab);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `${profilePath}${query ? `?${query}` : ""}#works`;
}

/** The tab named by `?tab=`: "results" or "on-sale"; anything else is "All", the default view. */
export function parseArtistWorksTab(value: string | string[] | undefined): ArtistWorksTab {
  const tab = Array.isArray(value) ? value[0] : value;
  return tab === "results" || tab === "on-sale" ? tab : "all";
}

export type ArtistWorksTabItem = {
  id: ArtistWorksTab;
  label: string;
  href: string;
  /** Left out at zero, so an empty tab carries no "0". */
  count?: number;
};

/** The three tabs, each a real address on the artist page (`#works` keeps the reader in place). */
export function artistWorksTabItems(input: {
  profilePath: string;
  works: ArtistWorks;
}): ArtistWorksTabItem[] {
  const { profilePath, works } = input;
  const item = (
    id: ArtistWorksTab,
    label: string,
    href: string,
    total: number,
  ): ArtistWorksTabItem => ({ id, label, href, ...(total > 0 ? { count: total } : {}) });
  return [
    item(
      "all",
      "All",
      artistWorksHref(profilePath, "all"),
      works.onSale.length + works.results.length,
    ),
    item("on-sale", "On sale", artistWorksHref(profilePath, "on-sale"), works.onSale.length),
    item("results", "Past results", artistWorksHref(profilePath, "results"), works.results.length),
  ];
}
