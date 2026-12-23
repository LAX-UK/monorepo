// Types for what the home page is made of. They live in lib so the staff preview (lib/admin) can
// read a composition without importing from components.
import type { HomeHangVM } from "@/lib/hang/home-hang";
import type { AlsoLiveVM } from "@/lib/home-sections/also-live";
import type { LotPoolTrace } from "@/lib/home-sections/lot-pool";
import type { HomeSections } from "@/lib/home-sections/types";
import type { HomeCover } from "@/lib/marketing-cover/home-cover";
import type { HomeStateResult } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

/** The place on the page that took a lot. */
export type HomeLotSlot = "hero" | "hang" | "rail" | "notable";

/** The hang needs two works with photographs: one is already the hero's work. */
export const HOME_HANG_MIN_WORKS = 2;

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

/** What the composition read, kept so staff can say why a lot is or is not on the page. */
export type HomeCompositionReads = {
  /** The sales read, as the page treats them (a sale run on ATG shows its display status). */
  sales: readonly Sale[];
  /** Every lot read for a sale, before the page filtered them, by sale id. */
  lots: ReadonlyMap<string, readonly Lot[]>;
  /** The sales the cover is made from, in slide order. */
  coverSaleIds: readonly string[];
  /** The sales the lots section drew from, in turn order. */
  poolSaleIds: readonly string[];
  /** Sales pinned to the home page, in pin order. */
  pinnedSaleIds: readonly string[];
  /** Sales whose featured lots could not be read by id: their featured lots are unchecked. */
  featuredReadFailed: ReadonlySet<string>;
};

/** Why each lot on the page is there. Staff read it; the public page never does. */
export type HomeCompositionTrace = {
  /** What was read to build the page. */
  reads: HomeCompositionReads;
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
