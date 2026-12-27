import { buildListHref } from "@/lib/admin/admin-list-params";
import { adminLotListPath } from "@/lib/admin/catalog-routes";

/**
 * The Lots tabs use the Sales words for a lot's life: Drafts, Upcoming, Live, Ended and Withdrawn.
 * `ending`, `attention` and `withdrawals` are views of work to do, reached from the attention
 * strip, the summary cards and older links; they are not tabs of their own, except that the
 * withdrawal requests get a tab while there are any.
 */
export type LotLensId =
  | "all"
  | "draft"
  | "upcoming"
  | "live"
  | "ended"
  | "withdrawn"
  | "ending"
  | "attention"
  | "withdrawals";

/** The lens ids that are one stored status; the tab shows that status. */
export const LOT_LENS_STATUS = {
  draft: "draft",
  upcoming: "scheduled",
  live: "active",
  ended: "ended",
  withdrawn: "cancelled",
} as const;

export const LOT_LENS_LABELS = {
  all: "All",
  draft: "Drafts",
  upcoming: "Upcoming",
  live: "Live",
  ended: "Ended",
  withdrawn: "Withdrawn",
} as const;

type StatusLens = keyof typeof LOT_LENS_STATUS;

const BASE = adminLotListPath();

const isStatusLens = (lens: string): lens is StatusLens => lens in LOT_LENS_STATUS;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string =>
  String(Array.isArray(value) ? value[0] : (value ?? ""));

export function lotLensHref(lens: LotLensId, current: Params): string {
  const clear = {
    lens: "",
    status: "",
    withdrawal: "",
    needsPhotos: "",
    sort: "",
    offset: 0,
  };
  if (isStatusLens(lens)) {
    return buildListHref(BASE, current, { ...clear, lens, status: LOT_LENS_STATUS[lens] });
  }
  switch (lens) {
    case "ending":
      return buildListHref(BASE, current, {
        ...clear,
        lens: "ending",
        status: "active",
        sort: "endingAsc",
      });
    case "attention":
      return buildListHref(BASE, current, {
        ...clear,
        lens: "attention",
        status: "draft",
        needsPhotos: "1",
        withdrawal: "",
      });
    case "withdrawals":
      return buildListHref(BASE, current, { ...clear, lens: "withdrawals" });
    default:
      return buildListHref(BASE, current, clear);
  }
}

const STORED_STATUS_LENS: Record<string, StatusLens> = {
  draft: "draft",
  scheduled: "upcoming",
  active: "live",
  ended: "ended",
  cancelled: "withdrawn",
};

export function lotActiveLensId(sp: Params): LotLensId {
  const lens = first(sp.lens);
  if (isStatusLens(lens)) return lens;
  if (lens === "ending" || lens === "attention" || lens === "withdrawals") return lens;
  if (first(sp.withdrawal) === "pending") return "withdrawals";
  if (first(sp.needsPhotos) === "1") return "attention";
  // A link that names only a stored status opens that status's tab.
  return STORED_STATUS_LENS[first(sp.status)] ?? "all";
}

/** The tabs, in the Sales order. Withdrawal requests join them while there are some. */
export function lotLensItems(sp: Params, withdrawalRequests = 0, active?: LotLensId) {
  const tabs = (Object.keys(LOT_LENS_LABELS) as Array<keyof typeof LOT_LENS_LABELS>).map((id) => ({
    id,
    label: LOT_LENS_LABELS[id],
    href: lotLensHref(id, sp),
  }));
  return withdrawalRequests > 0 || active === "withdrawals"
    ? [
        ...tabs,
        {
          id: "withdrawals" as const,
          label: "Withdrawal requests",
          href: lotLensHref("withdrawals", sp),
        },
      ]
    : tabs;
}
