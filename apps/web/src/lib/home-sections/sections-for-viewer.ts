import type { HomeLotCard, HomeSections } from "@/lib/home-sections/types";

const withoutPartnerWatch = (card: HomeLotCard): HomeLotCard =>
  card.line.external ? { ...card, watchable: false } : card;

function railWithoutPartnerWatch<Rail extends { lots: HomeLotCard[] }>(rail: Rail): Rail {
  return { ...rail, lots: rail.lots.map(withoutPartnerWatch) };
}

/**
 * The home sections as this viewer gets them. Staff (who may not take part) get no Watch on a lot
 * run on ATG; it is settled here, so the card only reads `watchable`. The "For you" row needs no
 * such step: staff have none.
 */
export function homeSectionsForViewer(sections: HomeSections, mayTakePart: boolean): HomeSections {
  if (mayTakePart) return sections;
  const { bidNow, highlights, topLotsOfSale } = sections;
  return {
    ...sections,
    ...(bidNow ? { bidNow: railWithoutPartnerWatch(bidNow) } : {}),
    ...(highlights ? { highlights: railWithoutPartnerWatch(highlights) } : {}),
    ...(topLotsOfSale ? { topLotsOfSale: railWithoutPartnerWatch(topLotsOfSale) } : {}),
  };
}
