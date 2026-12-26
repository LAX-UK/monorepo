import { buildListHref } from "@/lib/admin/admin-list-params";
import { adminSaleListPath } from "@/lib/admin/catalog-routes";
import type { StaffSaleBucket } from "@auction/domain";

/**
 * The Sales tabs, one word for each state staff see. A sale ATG owns sits in the tab its ATG
 * auction puts it in, whatever LAX stores.
 */
export const SALE_LENS_IDS = ["all", "drafts", "upcoming", "live", "ended", "cancelled"] as const;

export type SaleLensId = (typeof SALE_LENS_IDS)[number];

/** How an ended sale is settled: still to settle in LAX, settled, or settled by hand (ATG). */
export const SALE_SETTLEMENT_FILTERS = ["to_settle", "settled", "by_hand"] as const;

export type SaleSettlementFilter = (typeof SALE_SETTLEMENT_FILTERS)[number];

/** The staff state each tab lists; All lists every state. */
export const SALE_LENS_BUCKET: Record<SaleLensId, StaffSaleBucket | undefined> = {
  all: undefined,
  drafts: "draft",
  upcoming: "upcoming",
  live: "live",
  ended: "ended",
  cancelled: "cancelled",
};

export const SALE_LENS_LABELS: Record<SaleLensId, string> = {
  all: "All",
  drafts: "Drafts",
  upcoming: "Upcoming",
  live: "Live",
  ended: "Ended",
  cancelled: "Cancelled",
};

export const SALE_SETTLEMENT_LABELS: Record<SaleSettlementFilter, string> = {
  to_settle: "To settle",
  settled: "Settled",
  by_hand: "By hand (ATG)",
};

/** What a Sales URL asks for: a tab, and the filters that narrow it. */
export type SaleListView = {
  lens: SaleLensId;
  /** Ended sales only. */
  settlement?: SaleSettlementFilter;
  /** Drafts only: the drafts still missing lots or a venue. */
  needsSetup?: true;
};

type Params = Record<string, string | string[] | undefined>;

const BASE = adminSaleListPath();

const first = (value: string | string[] | undefined): string =>
  String(Array.isArray(value) ? value[0] : (value ?? ""))
    .trim()
    .toLowerCase();

const isLensId = (value: string): value is SaleLensId =>
  (SALE_LENS_IDS as readonly string[]).includes(value);

const isSettlement = (value: string): value is SaleSettlementFilter =>
  (SALE_SETTLEMENT_FILTERS as readonly string[]).includes(value);

/**
 * Tabs and filters that older links name, so a saved link still opens the right list: Closed
 * is the ended sales to settle, Settled the ended sales settled, Needs setup the drafts that need
 * setup, and a stored status names its tab.
 */
const LEGACY_VIEWS: Record<string, SaleListView> = {
  closed: { lens: "ended", settlement: "to_settle" },
  settled: { lens: "ended", settlement: "settled" },
  setup: { lens: "drafts", needsSetup: true },
  draft: { lens: "drafts" },
  scheduled: { lens: "upcoming" },
  active: { lens: "live" },
  ended: { lens: "ended" },
  cancelled: { lens: "cancelled" },
  upcoming: { lens: "upcoming" },
  live: { lens: "live" },
};

/**
 * The view a URL asks for. The tab comes from `lens`, then from a retired `lifecycle` or `status`
 * value; `settlement` and `needsSetup` narrow it where they apply (ended, drafts).
 */
export function resolveSaleListView(sp: Params): SaleListView {
  const lens = first(sp.lens);
  const lifecycle = first(sp.lifecycle);
  const status = first(sp.status);
  const named = isLensId(lens)
    ? { lens }
    : (LEGACY_VIEWS[lens] ?? LEGACY_VIEWS[lifecycle] ?? LEGACY_VIEWS[status]);
  const view: SaleListView = { ...(named ?? { lens: "all" as const }) };
  const settlement = first(sp.settlement);
  if (view.lens === "ended" && !view.settlement && isSettlement(settlement)) {
    view.settlement = settlement;
  }
  if (view.lens === "drafts" && first(sp.needsSetup) === "1") view.needsSetup = true;
  return view;
}

const CLEAR = {
  lens: "",
  lifecycle: "",
  status: "",
  settlement: "",
  needsSetup: "",
  offset: null,
};

export function saleLensHref(lens: SaleLensId, current: Params): string {
  return buildListHref(BASE, current, lens === "all" ? CLEAR : { ...CLEAR, lens });
}

export function saleActiveLensId(sp: Params): SaleLensId {
  return resolveSaleListView(sp).lens;
}

export function saleLensItems(sp: Params) {
  return SALE_LENS_IDS.map((id) => ({
    id,
    label: SALE_LENS_LABELS[id],
    href: saleLensHref(id, sp),
  }));
}
