import type {
  LotRailCardVM,
  LotRelatedRailVM,
} from "@/components/sections/artwork/artwork-view-models";
import type { ReactNode } from "react";

/** The rail with the markup the server builds for it; `LotMoreFromRail` only places these nodes. */
export type LotRailWithNodes = LotRelatedRailVM & { headingNode: ReactNode };

const SALE_HEADING_LEAD = "More from ";

/** The rail's heading: a sale rail sets its name under a "More from" line; the others stand alone. */
function railHeading(rail: LotRelatedRailVM): ReactNode {
  if (rail.mode === "sale" && rail.heading.startsWith(SALE_HEADING_LEAD)) {
    return (
      <>
        <p className="text-base leading-4 text-on-surface-variant">More from</p>
        <h2 className="mt-1 text-2xl font-semibold leading-6 text-on-surface">
          {rail.heading.slice(SALE_HEADING_LEAD.length)}
        </h2>
      </>
    );
  }
  return <h2 className="text-2xl font-semibold leading-6 text-on-surface">{rail.heading}</h2>;
}

/** A card's sale on one line, cut with an ellipsis; only a seller rail's cards carry a sale. */
function cardWithSaleName(card: LotRailCardVM): LotRailCardVM {
  if (!card.saleTitle) return card;
  return {
    ...card,
    saleName: (
      <p
        className="m-0 truncate text-xs text-on-surface-variant"
        data-testid="rail-sale-name"
        title={card.saleTitle}
      >
        {card.saleTitle}
      </p>
    ),
  };
}

/**
 * Builds the heading and each card's sale name on the server, so the rail's client code carries no
 * markup for either (the lot page's client JavaScript must not grow).
 */
export function withRailServerNodes(rail: LotRelatedRailVM): LotRailWithNodes {
  return { ...rail, headingNode: railHeading(rail), cards: rail.cards.map(cardWithSaleName) };
}
