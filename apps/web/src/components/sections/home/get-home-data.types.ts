import type {
  HomeComposition,
  HomeCompositionReads,
  HomeCompositionTrace,
  HomeJsonLdListEntry,
  HomePageParts,
} from "@/lib/home-sections/home-composition.types";

export type {
  HomeComposition,
  HomeCompositionReads,
  HomeCompositionTrace,
  HomeJsonLdListEntry,
  HomePageParts,
};

export type HomePageData = HomePageParts & {
  isAuthenticated: boolean;
  /** The viewer may take part (bid): false for staff (`resolveViewerParticipation`). */
  canParticipate: boolean;
  /** Lot IDs on the signed-in user’s watchlist (empty when logged out). */
  watchedLotIds: string[];
};
