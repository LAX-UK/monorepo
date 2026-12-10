import { SELL_HERO_TITLE } from "@/lib/marketing/sell-landing";
import type { PageCoverKey } from "@auction/types";

/** A page that carries a staff-chosen cover, as the staff screen names it. */
export type PageCoverPage = {
  key: PageCoverKey;
  /** What staff call the page in the list. */
  label: string;
  /** The title the page shows over its cover. */
  title: string;
  /** Where the page lives on the public site. */
  path: string;
  /** What the page shows when staff have chosen nothing. */
  automatic: string;
};

/** In the order the screen lists them. */
export const PAGE_COVER_PAGES: readonly PageCoverPage[] = [
  {
    key: "sell",
    label: "Sell",
    title: SELL_HERO_TITLE,
    path: "/sell",
    automatic: "the latest sold lot with a picture",
  },
  {
    key: "about",
    label: "About",
    title: "About LAX Bid",
    path: "/about",
    automatic: "a plain title",
  },
  {
    key: "private_sales",
    label: "Private sales",
    title: "Private sales",
    path: "/sell/private-sales",
    automatic: "a plain title",
  },
];
