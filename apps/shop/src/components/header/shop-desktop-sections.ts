import {
  EDITION_LINKS,
  MIN_PANEL_LINKS,
  SHOP_HEADER_NAV_ARTIST_LIMIT,
  SHOP_HEADER_NAV_CATEGORY_LIMIT,
  type ShopHeaderNavData,
  type ShopMegaMenuSection,
  shopMerchandiseNavSection,
} from "@/components/header/header-nav.config";
import type { MarketingMegaNavColumn } from "@auction/marketing-ui";

function editionsSection(data: ShopHeaderNavData | null): ShopMegaMenuSection {
  const categories = (data?.categories ?? []).slice(0, SHOP_HEADER_NAV_CATEGORY_LIMIT);
  const columns: MarketingMegaNavColumn[] = [
    { id: "browse", title: "Browse", items: EDITION_LINKS },
    ...(categories.length > 0
      ? [{ id: "categories", title: "Categories", items: categories }]
      : []),
  ];
  return {
    id: "editions",
    href: "/artworks",
    label: "Editions",
    items: [...EDITION_LINKS, ...categories],
    columns,
    viewAllHref: "/artworks",
    viewAllLabel: "View all editions",
  };
}

function artistsSection(data: ShopHeaderNavData | null): ShopMegaMenuSection {
  const artists = (data?.artists ?? []).slice(0, SHOP_HEADER_NAV_ARTIST_LIMIT);
  const base = {
    id: "artists",
    href: "/artists",
    label: "Artists",
    viewAllHref: "/artists",
    viewAllLabel: "View all artists",
  };
  if (artists.length < MIN_PANEL_LINKS) {
    return { ...base, items: [{ href: "/artists", label: "All artists" }], linkHref: "/artists" };
  }
  return {
    ...base,
    items: artists.map((artist) => ({
      href: artist.href,
      label: artist.name,
      ...(artist.imageUrl
        ? {
            media: {
              src: artist.imageUrl,
              alt: `Portrait of ${artist.name}`,
              caption: artist.name,
            },
          }
        : {}),
    })),
  };
}

/**
 * The desktop menu's sections, the plain panels as they are with no tiles: Editions' browse links
 * and categories in columns, Artists as a name list with portraits, then Merchandise when it is
 * on. Composed on the server, so none of it is sent to the browser.
 */
export function buildShopDesktopMenuSections(
  merchandiseEnabled: boolean,
  data: ShopHeaderNavData | null = null,
): ShopMegaMenuSection[] {
  const sections = [editionsSection(data), artistsSection(data)];
  return merchandiseEnabled ? [...sections, shopMerchandiseNavSection] : sections;
}
