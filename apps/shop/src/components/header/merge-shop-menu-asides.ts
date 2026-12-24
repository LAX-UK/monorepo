import type { ShopMegaMenuSection } from "@/components/header/header-nav.config";
import type { ReactNode } from "react";

type SectionBrowse = (section: ShopMegaMenuSection) => ShopMegaMenuSection;

/**
 * What a panel lists beside its tiles. The tiles show the categories and the artists, so the
 * browse list keeps only the links that lead elsewhere; the phone menu keeps the full list.
 */
const BROWSE_BESIDE_TILES: Record<string, SectionBrowse> = {
  editions: (section) => {
    const { columns, ...rest } = section;
    return { ...rest, items: columns?.[0]?.items ?? section.items };
  },
  artists: (section) => {
    const { viewAllHref: _href, viewAllLabel: _label, linkHref: _link, ...rest } = section;
    return { ...rest, items: [{ href: "/artists", label: "All artists" }] };
  },
};

/**
 * The desktop sections: each one the server drew tiles for gets them as its `aside`, with the
 * browse links beside them. A section with no aside comes back as it is, so its panel stays
 * today's plain list.
 */
export function withShopMenuAsides(
  sections: readonly ShopMegaMenuSection[],
  asides: Readonly<Record<string, ReactNode>>,
): ShopMegaMenuSection[] {
  return sections.map((section) => {
    const aside = asides[section.id];
    const browse = BROWSE_BESIDE_TILES[section.id];
    if (!aside || !browse) return section;
    return { ...browse(section), aside };
  });
}
