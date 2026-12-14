import { lotOutcome } from "@/lib/lot/lot-outcome";
import type { Lot } from "@auction/types";

export type ArtistWorksTab = "all" | "on-sale" | "results";

export type ArtistWorks = {
  /** Lots open for bidding or scheduled to open. */
  onSale: Lot[];
  /** Ended lots with a settled result, sold or unsold, newest ended first. */
  results: Lot[];
};

/** An ended lot has a result to show once the hammer has settled it as sold or unsold. */
function hasSettledResult(lot: Lot): boolean {
  if (lot.status !== "ended") return false;
  const outcome = lotOutcome(lot);
  return outcome === "sold" || outcome === "unsold";
}

function endedAt(lot: Lot): number {
  return new Date(lot.endTime).getTime() || 0;
}

/**
 * Splits an artist's public lots into what is on sale and the past results. Results are every
 * ended lot whose outcome is known, sold or unsold, newest first. A result still pending (the
 * winner has not paid and the lot is being offered on) and lots that never ran, such as
 * withdrawn ones, are left out.
 */
export function splitArtistWorks(lots: readonly Lot[]): ArtistWorks {
  const onSale: Lot[] = [];
  const results: Lot[] = [];
  for (const lot of lots) {
    if (lot.status === "active" || lot.status === "scheduled") onSale.push(lot);
    else if (hasSettledResult(lot)) results.push(lot);
  }
  results.sort((a, b) => endedAt(b) - endedAt(a));
  return { onSale, results };
}

/** On-sale lots first, then the past results, each group in its own order. */
export function allArtistWorks(works: ArtistWorks): Lot[] {
  return [...works.onSale, ...works.results];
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
    item("all", "All", `${profilePath}#works`, works.onSale.length + works.results.length),
    item("on-sale", "On sale", `${profilePath}?tab=on-sale#works`, works.onSale.length),
    item("results", "Past results", `${profilePath}?tab=results#works`, works.results.length),
  ];
}
