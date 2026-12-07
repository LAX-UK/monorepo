/**
 * Which state the public home page is in, derived only from the sales on offer.
 * Pure: the caller supplies `now`, the sales, any staff pins and the viewer.
 *
 * States are checked in priority order, so exactly one applies:
 * live, just ended, upcoming, recent results, between seasons.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The windows that decide the state. One table so operations can tune them. */
export const HOME_STATE_WINDOWS = {
  /** A sale that ended within this many hours leads with its results. */
  justEndedHours: 72,
  /** A sale opening within this many days leads the page. */
  upcomingDays: 60,
  /** A sale that ended within this many days leads with recent results. */
  recentResultsDays: 90,
  /** Ended sales within this many days feed the results band. */
  resultsBandDays: 365,
} as const;

export type HomeStateWindows = { [K in keyof typeof HOME_STATE_WINDOWS]: number };

export const homeStates = [
  "live",
  "justEnded",
  "upcoming",
  "recentResults",
  "betweenSeasons",
] as const;
export type HomeState = (typeof homeStates)[number];

export type HomeSectionId =
  | "inThisSale"
  | "highlightsFromNextSale"
  | "topLotsOfSale"
  | "comingUp"
  | "notableResults"
  | "recentResults"
  | "departments"
  | "artists"
  | "selling"
  | "alerts"
  | "fromLaxAndPress";

/** The sections below the hero for each state, in page order. */
export const HOME_SECTION_ORDER: Readonly<Record<HomeState, readonly HomeSectionId[]>> = {
  live: ["inThisSale", "comingUp", "recentResults", "departments", "selling", "alerts"],
  justEnded: ["comingUp", "departments", "artists", "selling", "alerts"],
  upcoming: [
    "highlightsFromNextSale",
    "comingUp",
    "departments",
    "recentResults",
    "selling",
    "alerts",
  ],
  recentResults: ["topLotsOfSale", "selling", "departments", "artists", "alerts"],
  betweenSeasons: [
    "notableResults",
    "recentResults",
    "selling",
    "departments",
    "artists",
    "fromLaxAndPress",
  ],
};

export type HomeSaleFacts = {
  id: string;
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled";
  startTime: Date;
  endTime: Date;
  /**
   * For an ended sale: how many lots sold once its results are final, or null while they are
   * still being settled. Left out when the caller does not know, and the sale is then treated as
   * having results.
   */
  soldLotCount?: number | null | undefined;
};

export type HomeBidderApproval = "approved" | "pending" | "declined";

export type HomeViewer =
  | { signedIn: false }
  | {
      signedIn: true;
      approval: HomeBidderApproval;
      alertsOn: boolean;
      /** Followed artists with works in the lead sale. */
      followedArtistsInLeadSale: number;
    };

/** What replaces the register prompt. */
export type HomeRegisterSwap = "register" | "completeApproval" | "none";
/** What the alerts control shows. */
export type HomeAlertsSwap = "signUp" | "getAlerts" | "alertsOn";

export type HomeViewerSwaps = {
  register: HomeRegisterSwap;
  alerts: HomeAlertsSwap;
  /** Followed artists with works in the lead sale; 0 hides the line. */
  followedArtistsLine: number;
};

export type HomeStateInput = {
  sales: readonly HomeSaleFacts[];
  now: Date;
  /** Staff-pinned sale ids; a pin wins only among sales that are live. */
  pinnedSaleIds?: readonly string[];
  viewer?: HomeViewer;
  windows?: HomeStateWindows;
};

/** Most live sales that get a tab in the "Live now" section; the rest sit behind a link. */
export const HOME_LIVE_TABS_MAX = 3;

export type HomeStateResult = {
  state: HomeState;
  /** The sale that leads the hero, or null between seasons with nothing to show. */
  leadSaleId: string | null;
  /** Sections below the hero, in order. */
  sections: readonly HomeSectionId[];
  /** Every live sale by soonest close. The lead is one of them; `leadSaleId` marks it. */
  liveSaleIds: readonly string[];
  /** Scheduled sales at any distance, soonest first. */
  comingUpSaleIds: readonly string[];
  /**
   * Sales ended within the results-band window that sold at least one lot, newest first. A sale
   * that sold nothing, or whose results are not final yet, is skipped, so the first id is always
   * a sale with results to show.
   */
  resultsBandSaleIds: readonly string[];
  /**
   * The subset of `resultsBandSaleIds` that ended within `recentResultsDays` (90), newest first:
   * the sales the Recent results rows draw from. Between seasons the page uses the full
   * `resultsBandSaleIds` list instead.
   */
  recentResultsSaleIds: readonly string[];
  viewerSwaps: HomeViewerSwaps;
};

export function resolveHomeViewerSwaps(viewer: HomeViewer | undefined): HomeViewerSwaps {
  if (!viewer?.signedIn) return { register: "register", alerts: "signUp", followedArtistsLine: 0 };
  return {
    register: viewer.approval === "pending" ? "completeApproval" : "none",
    alerts: viewer.alertsOn ? "alertsOn" : "getAlerts",
    followedArtistsLine: Math.max(0, Math.floor(viewer.followedArtistsInLeadSale)),
  };
}

/** Removes sections that have nothing to show; the order is kept. */
export function pruneEmptyHomeSections(
  sections: readonly HomeSectionId[],
  hasContent: (section: HomeSectionId) => boolean,
): HomeSectionId[] {
  return sections.filter(hasContent);
}

function byTime(pick: (sale: HomeSaleFacts) => Date, direction: 1 | -1) {
  return (a: HomeSaleFacts, b: HomeSaleFacts) =>
    direction * (pick(a).getTime() - pick(b).getTime()) || a.id.localeCompare(b.id);
}

function bySoonestClose(live: readonly HomeSaleFacts[]): HomeSaleFacts[] {
  return [...live].sort(byTime((s) => s.endTime, 1));
}

/** A staff pin wins among live sales; otherwise the soonest close. */
function pickLive(live: HomeSaleFacts[], pinned: ReadonlySet<string>): HomeSaleFacts | null {
  const sorted = bySoonestClose(live);
  return sorted.find((s) => pinned.has(s.id)) ?? sorted[0] ?? null;
}

/**
 * The live sales that get a tab: the soonest closing, at most `max`. The lead always has a tab,
 * taking the last place when it closes later than the others. Order is soonest close first.
 */
export function liveTabSaleIds(
  liveSaleIds: readonly string[],
  leadSaleId: string | null,
  max: number = HOME_LIVE_TABS_MAX,
): string[] {
  const first = liveSaleIds.slice(0, max);
  if (!leadSaleId || first.includes(leadSaleId) || !liveSaleIds.includes(leadSaleId)) return first;
  return [...first.slice(0, max - 1), leadSaleId];
}

/**
 * The tab open first. A visitor sees the lead sale. A signed-in bidder sees the first tab, in
 * tab order, for a sale they are registered or bidding in; with none, the lead.
 */
export function defaultLiveTab(
  tabSaleIds: readonly string[],
  leadSaleId: string | null,
  engagedSaleIds: ReadonlySet<string> = new Set(),
): string | null {
  const engaged = tabSaleIds.find((id) => engagedSaleIds.has(id));
  if (engaged) return engaged;
  if (leadSaleId && tabSaleIds.includes(leadSaleId)) return leadSaleId;
  return tabSaleIds[0] ?? null;
}

/** Whether an ended sale has sold lots to show; a sale whose count is unknown is kept. */
export function homeSaleHasSoldLots(sale: Pick<HomeSaleFacts, "soldLotCount">): boolean {
  if (sale.soldLotCount === undefined) return true;
  return sale.soldLotCount !== null && sale.soldLotCount > 0;
}

export function resolveHomeState(input: HomeStateInput): HomeStateResult {
  const w = input.windows ?? HOME_STATE_WINDOWS;
  const nowMs = input.now.getTime();
  const pinned = new Set(input.pinnedSaleIds ?? []);
  const sales = input.sales;

  const ageMs = (s: HomeSaleFacts) => Math.max(0, nowMs - s.endTime.getTime());
  const live = sales.filter((s) => s.status === "active");
  const scheduled = sales
    .filter((s) => s.status === "scheduled")
    .sort(byTime((s) => s.startTime, 1));
  const ended = sales.filter((s) => s.status === "ended").sort(byTime((s) => s.endTime, -1));

  const justEnded = ended.filter((s) => ageMs(s) <= w.justEndedHours * HOUR_MS);
  const upcoming = scheduled.filter(
    (s) => s.startTime.getTime() - nowMs <= w.upcomingDays * DAY_MS,
  );
  const recent = ended.filter((s) => ageMs(s) <= w.recentResultsDays * DAY_MS);
  const band = ended.filter((s) => ageMs(s) <= w.resultsBandDays * DAY_MS);
  const bandWithResults = band.filter(homeSaleHasSoldLots);

  let state: HomeState;
  let lead: HomeSaleFacts | null;
  const liveLead = pickLive(live, pinned);
  if (liveLead) {
    state = "live";
    lead = liveLead;
  } else if (justEnded[0]) {
    state = "justEnded";
    lead = justEnded[0];
  } else if (upcoming[0]) {
    state = "upcoming";
    lead = upcoming[0];
  } else if (recent[0]) {
    state = "recentResults";
    lead = recent[0];
  } else {
    state = "betweenSeasons";
    lead = bandWithResults[0] ?? band[0] ?? null;
  }

  return {
    state,
    leadSaleId: lead?.id ?? null,
    sections: HOME_SECTION_ORDER[state],
    liveSaleIds: bySoonestClose(live).map((s) => s.id),
    comingUpSaleIds: scheduled.map((s) => s.id),
    resultsBandSaleIds: bandWithResults.map((s) => s.id),
    recentResultsSaleIds: recent.filter(homeSaleHasSoldLots).map((s) => s.id),
    viewerSwaps: resolveHomeViewerSwaps(input.viewer),
  };
}
