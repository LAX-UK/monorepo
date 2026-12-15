import type { MegaMenuSection } from "@/components/layout/header-nav-config";
import { menuTilePicture } from "@/components/layout/menu-tile-picture-node";
import type { MenuResultTile, MenuResults } from "@/lib/marketing/menu-results";
import { MarketingMegaMenuTileRow } from "@auction/marketing-ui/header/marketing-mega-menu-tile-row";
import { MarketingMenuTile } from "@auction/marketing-ui/header/marketing-menu-tile";

function ResultTile({ tile }: { tile: MenuResultTile }) {
  const { node, onMat } = menuTilePicture(tile.picture, tile.title);
  return (
    <MarketingMenuTile
      href={tile.href}
      title={tile.title}
      picture={node}
      onMat={onMat}
      lines={[tile.line1, tile.line2]}
      linkAttributes={{ "data-megamenu-link": "" }}
    />
  );
}

/** The Results panel's tiles: the latest finished sales, drawn on the server (no client code). */
export function ResultsMenuAside({ results }: { results: MenuResults }) {
  return (
    <MarketingMegaMenuTileRow
      heading="Latest results"
      viewAllHref="/results"
      viewAllLabel="All results"
      testId="results-menu-tile-row"
    >
      {results.tiles.map((tile) => (
        <ResultTile key={tile.id} tile={tile} />
      ))}
    </MarketingMegaMenuTileRow>
  );
}

/**
 * Turns Results into a menu: the tiles beside its two links. The plain `linkHref` goes, or the
 * bar would draw a link and never open the panel. With nothing to show the sections come back as
 * they are and Results stays the plain link.
 */
export function withResultsMenuAside(
  sections: MegaMenuSection[],
  results: MenuResults | null,
): MegaMenuSection[] {
  if (!results || results.tiles.length === 0) return sections;
  const aside = <ResultsMenuAside results={results} />;
  return sections.map((section) => {
    if (section.id !== "results") return section;
    const { linkHref: _plainLink, ...menu } = section;
    return { ...menu, aside };
  });
}
