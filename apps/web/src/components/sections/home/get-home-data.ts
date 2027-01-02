import "server-only";

import { buildHomeComposition } from "@/components/sections/home/build-home-composition";
import type { HomePageData } from "@/components/sections/home/get-home-data.types";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { getServerWatchedLotIdSet } from "@/lib/data/http/watchlist.server";
import { homeSectionsForViewer } from "@/lib/home-sections/sections-for-viewer";
import { resolveViewerParticipation } from "@/lib/presenters/viewer-participation";
import { cache } from "react";

export { HOME_UPCOMING_LIMIT } from "@/components/sections/home/get-home-data.constants";
export type {
  HomeJsonLdListEntry,
  HomePageData,
} from "@/components/sections/home/get-home-data.types";

/**
 * The home page's data: the public composition, plus what depends on the viewer (the session and
 * the lots they watch). The three are read side by side.
 */
export const getHomeData = cache(async (): Promise<HomePageData> => {
  const [session, watchedSet, composition] = await Promise.all([
    getServerSessionUser(),
    getServerWatchedLotIdSet(),
    buildHomeComposition(new Date()),
  ]);
  const { salesLoaded: _salesLoaded, trace: _trace, ...page } = composition;

  const canParticipate = resolveViewerParticipation(session).canParticipateAsBuyer;

  return {
    ...page,
    sections: homeSectionsForViewer(page.sections, canParticipate),
    isAuthenticated: Boolean(session),
    canParticipate,
    watchedLotIds: Array.from(watchedSet),
  };
});
