import type { HomeLotCard, HomeSections } from "@/lib/home-sections/types";

const withoutPartnerWatch = (card: HomeLotCard): HomeLotCard =>
  card.line.external ? { ...card, watchable: false } : card;

type LotSection = { lots: HomeLotCard[] };

const isLotSection = (section: unknown): section is LotSection =>
  typeof section === "object" && section !== null && "lots" in section;

const sectionWithoutPartnerWatch = <Section>(section: Section): Section =>
  isLotSection(section) ? { ...section, lots: section.lots.map(withoutPartnerWatch) } : section;

/**
 * The home sections as this viewer gets them. Staff (who may not take part) get no Watch on a lot
 * run on ATG; it is settled here, so the card only reads `watchable`. Every section that carries
 * lot cards gets the step. The "For you" row needs none: staff have none.
 */
export function homeSectionsForViewer(sections: HomeSections, mayTakePart: boolean): HomeSections {
  if (mayTakePart) return sections;
  return Object.fromEntries(
    Object.entries(sections).map(([key, section]) => [key, sectionWithoutPartnerWatch(section)]),
  ) as HomeSections;
}
