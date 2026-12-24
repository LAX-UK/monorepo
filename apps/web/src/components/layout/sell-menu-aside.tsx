import type { MegaMenuLink, MegaMenuSection } from "@/components/layout/header-nav-config";
import { menuTilePicture } from "@/components/layout/menu-tile-picture-node";
import { restoreDashboardHrefForAuthed } from "@/lib/marketing/mega-menu-href-rewrite";
import type { MenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import { MarketingMegaMenuLinkColumn } from "@auction/marketing-ui/header/marketing-mega-menu-link-column";
import { MarketingMegaMenuTileRow } from "@auction/marketing-ui/header/marketing-mega-menu-tile-row";
import { MarketingMenuTile } from "@auction/marketing-ui/header/marketing-menu-tile";

/**
 * The Sell links that name a department; the panel lists them apart from the rest. Kept here, in
 * server-only code, so the menu catalogue the header's client code imports does not grow.
 */
const SELL_DEPARTMENT_HREFS: ReadonlySet<string> = new Set([
  "/sell/watches",
  "/sell/motor-cars",
  "/sell/prints",
  "/sell/estate",
  "/sell/corporate",
]);

/** The Sell panel's body, drawn on the server (no client code): two link columns, then the promo. */
export function SellMenuAside({
  promo,
  links,
}: {
  promo: MenuSellPromo;
  links: readonly MegaMenuLink[];
}) {
  const { node, onMat } = menuTilePicture(promo.picture, promo.title);
  return (
    <>
      <MarketingMegaMenuLinkColumn
        title="Selling with us"
        links={links.filter((link) => !SELL_DEPARTMENT_HREFS.has(link.href))}
      />
      <MarketingMegaMenuLinkColumn
        title="By department"
        links={links.filter((link) => SELL_DEPARTMENT_HREFS.has(link.href))}
      />
      <MarketingMegaMenuTileRow heading="Sell with us" testId="sell-menu-tile-row">
        <MarketingMenuTile
          href={promo.href}
          title={promo.title}
          picture={node}
          onMat={onMat}
          lines={[promo.line]}
          linkAttributes={{ "data-megamenu-link": "" }}
        />
      </MarketingMegaMenuTileRow>
    </>
  );
}

/**
 * Turns the Sell panel into two titled link columns, "Selling with us" and "By department", with
 * the promo tile beside them, all drawn in the section's `aside` so the header's client code
 * is unchanged. The links keep their order and wording. `items` go to `featuredLinks`, which the
 * phone menu lists in place of them, so the phone menu is as it was; the desktop panel's Browse
 * block is then empty and takes no room. The links are the plain dashboard addresses, as the
 * promo tile's is: the client only swaps the addresses of `items` for a signed-in visitor, and a
 * visitor who is not signed in is sent to sign in by the page. With no promo the sections come
 * back as they are and Sell is today's plain list.
 */
export function withSellMenuAside(
  sections: MegaMenuSection[],
  promo: MenuSellPromo | null,
): MegaMenuSection[] {
  if (!promo) return sections;
  return sections.map((section) => {
    if (section.id !== "sell") return section;
    const links = section.items.map(({ href, label }) => ({
      href: restoreDashboardHrefForAuthed(href),
      label,
    }));
    return {
      ...section,
      items: [],
      featuredLinks: links,
      aside: <SellMenuAside promo={promo} links={links} />,
    };
  });
}
