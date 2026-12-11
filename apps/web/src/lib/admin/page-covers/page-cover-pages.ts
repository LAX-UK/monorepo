import { SELL_HERO_TITLE } from "@/lib/marketing/sell-landing";
import { PAGE_COVER_FALLBACK, type PageCoverFallback } from "@auction/domain";
import type { PageCoverKey, PageCoverLook } from "@auction/types";
import { PAGE_PICTURES_PATH } from "./page-pictures-path";

export { PAGE_PICTURES_PATH };

/** What staff call each look, wherever it is named: the list and the form. */
export const LOOK_NAME: Record<PageCoverLook, string> = {
  photo: "Photo cover",
  object: "Object cover",
};

/** The screen's form for one page. */
export function pageCoverFormPath(key: PageCoverKey): string {
  return `${PAGE_PICTURES_PATH}/${key}`;
}

/** What a page shows with no picture chosen, in the words staff read. */
const FALLBACK_COPY: Record<PageCoverFallback, string> = {
  latest_sold_lot: "the latest sold lot with a picture",
  plain: "a plain title",
};

/** A page that carries a staff-chosen cover, as the staff screen names it. */
export type PageCoverPage = {
  key: PageCoverKey;
  /** What staff call the page in the list. */
  label: string;
  /** The title the page shows over its cover. */
  title: string;
  /** Where the page lives on the public site. */
  path: string;
  /** What the page shows when staff have chosen nothing, from the rule the pages follow. */
  automatic: string;
};

function page(key: PageCoverKey, label: string, title: string, path: string): PageCoverPage {
  return { key, label, title, path, automatic: FALLBACK_COPY[PAGE_COVER_FALLBACK[key]] };
}

/** In the order the screen lists them. */
export const PAGE_COVER_PAGES: readonly PageCoverPage[] = [
  page("sell", "Sell", SELL_HERO_TITLE, "/sell"),
  page("about", "About", "About LAX Bid", "/about"),
  page("private_sales", "Private sales", "Private sales", "/sell/private-sales"),
];

/** The public page that shows `key`'s cover. */
export function publicPathOf(key: PageCoverKey): string {
  return PAGE_COVER_PAGES.find((candidate) => candidate.key === key)?.path ?? "/";
}
