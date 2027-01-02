import type { HomeLotCard } from "@/lib/home-sections/types";
import type { LotQuickLookVM } from "./types";

/**
 * A home rail card's quick look: what the card itself knows (the lot page has the rest). Kept in
 * its own module so the home page's first load does not pull in the catalogue mappers' price
 * helpers, which only the sale and artwork pages need.
 */
export function lotQuickLookFromHomeLot(card: HomeLotCard): LotQuickLookVM {
  return {
    id: card.id,
    href: card.href,
    title: card.title,
    subtitle: card.artistName ?? "",
    ...(card.artistName ? { artist: card.artistName } : {}),
    imageUrl: card.image.src,
    imageAlt: card.imageAlt,
    status: card.status,
    ...(card.timeZone ? { timeZone: card.timeZone } : {}),
    lotLabel: card.lotLabel,
    ...(card.hasWinner !== undefined ? { hasWinner: card.hasWinner } : {}),
    ...(card.resultPending ? { resultPending: true as const } : {}),
    ...(card.estimate ? { estimateLabel: "Estimate", estimateValue: card.estimate } : {}),
    ...(card.inRoomOnly ? { inRoom: true as const } : {}),
    ...(card.line.external ? { external: true as const } : {}),
    ...(card.line.external && !card.watchable ? { watchClosed: true as const } : {}),
  };
}
