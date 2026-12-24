import type { MarketingMegaNavColumn, MarketingMegaNavItem } from "@auction/marketing-ui";
import type { ReactNode } from "react";

export type ShopMegaMenuItem = MarketingMegaNavItem;

/**
 * A primary nav entry. `items` is the flat list the phone menu shows; on desktop `columns`, when
 * present, replace it, and `linkHref` makes the entry a plain link with no panel. Only the
 * desktop sections, composed on the server, carry `columns`, item pictures and an `aside`.
 */
export type ShopMegaMenuSection = {
  id: string;
  href: string;
  label: string;
  items: readonly ShopMegaMenuItem[];
  columns?: readonly MarketingMegaNavColumn[];
  linkHref?: string;
  /** Absent when the panel's tiles lead to the full list themselves. */
  viewAllHref?: string;
  viewAllLabel?: string;
  /** Server-drawn picture tiles beside the browse links; set only on the desktop sections. */
  aside?: ReactNode;
};

export type ShopHeaderNavArtist = { name: string; href: string; imageUrl: string | null };
export type ShopHeaderNavCategory = { label: string; href: string };

/** Catalogue data behind the menus; null when it could not be loaded in time. */
export type ShopHeaderNavData = {
  /** Artists with at least one published edition. */
  artists: readonly ShopHeaderNavArtist[];
  /** Categories that hold a live edition. */
  categories: readonly ShopHeaderNavCategory[];
};

/** A menu panel needs at least this many real destinations; below it the entry is a plain link. */
export const MIN_PANEL_LINKS = 3;
/** The most artists, categories and tiles a menu shows; CSS shows 4, 5 or 6 tiles by width. */
export const SHOP_MENU_LIMIT = 6;

export const EDITION_LINKS: readonly ShopMegaMenuItem[] = [
  { href: "/artworks", label: "All editions" },
  { href: "/artworks?availability=available", label: "Available now" },
  { href: "/categories", label: "All categories" },
];

export const shopMerchandiseNavSection: ShopMegaMenuSection = {
  id: "merchandise",
  href: "/merchandise",
  label: "Merchandise",
  viewAllHref: "/merchandise",
  viewAllLabel: "View all merchandise",
  items: [{ href: "/merchandise", label: "All merchandise" }],
  linkHref: "/merchandise",
};

/**
 * The phone menu's sections: names only (HM14), the browse links and categories for Editions and
 * the artists' names for Artists, then Merchandise when it is on. This is all the browser needs;
 * the desktop panels, with their columns and pictures, are composed on the server
 * (`buildShopDesktopMenuSections`).
 */
export function buildShopPhoneMenuSections(
  merchandiseEnabled: boolean,
  data: ShopHeaderNavData | null = null,
): ShopMegaMenuSection[] {
  const categories = (data?.categories ?? []).slice(0, SHOP_MENU_LIMIT);
  const artists = (data?.artists ?? []).slice(0, SHOP_MENU_LIMIT);
  const sections: ShopMegaMenuSection[] = [
    {
      id: "editions",
      href: "/artworks",
      label: "Editions",
      items: [...EDITION_LINKS, ...categories],
      viewAllHref: "/artworks",
      viewAllLabel: "View all editions",
    },
    {
      id: "artists",
      href: "/artists",
      label: "Artists",
      viewAllHref: "/artists",
      viewAllLabel: "View all artists",
      ...(artists.length < MIN_PANEL_LINKS
        ? { items: [{ href: "/artists", label: "All artists" }], linkHref: "/artists" }
        : { items: artists.map((artist) => ({ href: artist.href, label: artist.name })) }),
    },
  ];
  return merchandiseEnabled ? [...sections, shopMerchandiseNavSection] : sections;
}
