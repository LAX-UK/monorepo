import type { HomeLotSlot } from "@/components/sections/home/get-home-data.lot-pool";
import type { HomeHangVM } from "@/lib/hang/home-hang";
import type { AlsoLiveVM } from "@/lib/home-sections/also-live";
import type { LotPoolTrace } from "@/lib/home-sections/lot-pool";
import type { HomeSections } from "@/lib/home-sections/types";
import type { HomeCover } from "@/lib/marketing-cover/home-cover";
import type { HomeStateResult } from "@auction/domain";
import type { Sale } from "@auction/types";

/** Minimal shape for `itemList` JSON-LD when there are no upcoming sales. */
export type HomeJsonLdListEntry = { title: string; href: string };

/** The parts of the home page that do not depend on who is looking. */
export type HomePageParts = {
  /** Which content state the page is in, with its section order and lead sale. */
  homeState: HomeStateResult;
  /** The works hung under the hero; `null` when fewer than two have photographs. */
  hang: HomeHangVM | null;
  /** Two or more live sales: the ones the cover does not show, as compact rows. Replaces `hang` when set. */
  alsoLive: AlsoLiveVM | null;
  /** The cover slides, built for a visitor who is not signed in. */
  cover: HomeCover;
  /** Every section below the hang that has something to show, keyed by section. */
  sections: HomeSections;
  /** Lots promoted for structured data when there are no upcoming sales. */
  jsonLdListFallback: HomeJsonLdListEntry[];
  /** First N sales (for Event-rich JSON-LD). */
  upcomingSales: Sale[];
};

/** Why each lot on the page is there. Staff read it; the public page never does. */
export type HomeCompositionTrace = {
  /** The place on the page that took each lot it shows. */
  claimedBy: ReadonlyMap<string, HomeLotSlot>;
  /** Why the lots section took its lots; `null` when the rail ranks one sale's sold lots instead. */
  pool: LotPoolTrace | null;
};

/** What `buildHomeComposition` returns: the page's public parts, and how they were put together. */
export type HomeComposition = HomePageParts & {
  /** False when the sales read failed, so the page says nothing about any sale. */
  salesLoaded: boolean;
  trace: HomeCompositionTrace;
};

export type HomePageData = HomePageParts & {
  isAuthenticated: boolean;
  /** The viewer may take part (bid): false for staff (`resolveViewerParticipation`). */
  canParticipate: boolean;
  /** Lot IDs on the signed-in user’s watchlist (empty when logged out). */
  watchedLotIds: string[];
};
