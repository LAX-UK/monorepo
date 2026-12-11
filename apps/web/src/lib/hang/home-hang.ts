import { type HangLabelModel, hangLabelModel } from "@/lib/hang/hang-label";
import { type HangLotPhoto, hangLotPhoto } from "@/lib/hang/hang-lot";
import { pickHangLots } from "@/lib/hang/hang-selection";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { lotPath, salePath } from "@/lib/seo/url";
import { LONDON_TIME_ZONE, formatDayMonth } from "@auction/datetime";
import type { HomeStateResult } from "@auction/domain";
import { artworkAlt } from "@auction/domain/artwork-alt";
import { HANG_MAX_WORKS } from "@auction/marketing-ui/hang/hang-layout";
import type { Lot, Sale } from "@auction/types";

/** A sale with the lots fetched for it. */
export type HangSale = { sale: Sale; lots: Lot[]; lotCount: number };

export type HomeHangWork = {
  lotId: string;
  href: string;
  photo: HangLotPhoto;
  /** What the work's picture shows. */
  imageAlt: string;
  label: HangLabelModel;
};

export type HomeHangVM = {
  /**
   * "In this sale" while a sale is live; "Sold in this sale" once the cover's own sale has ended;
   * "Recently sold" between seasons, when the row is not the cover's sale.
   */
  kind: "inSale" | "soldInSale" | "recentlySold";
  title: string;
  /** Text before the scale note: "8 lots", or "September Modern British · 4 lots sold". */
  summary: string;
  /** Whether to add "hung at true relative scale" (only when the wall is to scale). */
  scaleNote: boolean;
  seeAll: { href: string; label: string; tileNote?: string };
  works: HomeHangWork[];
};

/** The parts of the home state that decide what hangs. */
export type HomeHangState = Pick<HomeStateResult, "state" | "leadSaleId" | "resultsBandSaleIds">;

/**
 * How many candidates the wall is offered: more than it hangs. The page gives each lot to one
 * place and the cover takes its lots first, so spare candidates make up the dozen when the cover
 * took some of the best (the page caps the wall at `HANG_MAX_WORKS`).
 */
const HANG_CANDIDATES = HANG_MAX_WORKS * 2;

/** Ended sales mixed on the wall between seasons. */
const BAND_SALES = 2;

/**
 * Which sales' lots the hang needs for this home state: the lead sale when a sale is live,
 * just ended or in recent results; the last two ended sales between seasons. (An upcoming sale
 * has no hang: the page leads with its lots section.)
 */
export function hangSaleIds(state: HomeHangState): string[] {
  if (state.state === "betweenSeasons") return state.resultsBandSaleIds.slice(0, BAND_SALES);
  return state.leadSaleId ? [state.leadSaleId] : [];
}

/** What each home state hangs. Between seasons the cover is not the sale the row comes from. */
const HANG_KIND_BY_STATE: Readonly<
  Record<Exclude<HomeHangState["state"], "upcoming">, HomeHangVM["kind"]>
> = {
  live: "inSale",
  justEnded: "soldInSale",
  recentResults: "soldInSale",
  betweenSeasons: "recentlySold",
};

export function hangKind(state: Exclude<HomeHangState["state"], "upcoming">): HomeHangVM["kind"] {
  return HANG_KIND_BY_STATE[state];
}

/** What can hang, in hanging order, before the page gives each lot to one place. */
export type HangPlan = {
  kind: HomeHangVM["kind"];
  /** The sales the candidates come from. */
  sales: readonly HangSale[];
  /** Several sales share the wall, so each label names its sale. */
  mixed: boolean;
  candidates: Lot[];
};

export function soldLots(entry: HangSale): Lot[] {
  return entry.lots.filter((lot) => lot.status === "ended" && lotWasSold(lot));
}

/**
 * The candidates for the wall: the lead sale's featured lots first, then its top lots. Results
 * walls take sold lots only. `null` when there is nothing to hang.
 */
export function planHomeHang(state: HomeHangState, loaded: readonly HangSale[]): HangPlan | null {
  // A sale that is only coming up leads with its lots section, not a hang.
  if (state.state === "upcoming") return null;
  const kind = hangKind(state.state);
  const byId = new Map(loaded.map((entry) => [entry.sale.id, entry]));
  const wanted = hangSaleIds(state).flatMap((id) => byId.get(id) ?? []);

  if (kind === "inSale") {
    const entry = wanted[0];
    if (!entry) return null;
    const candidates = pickHangLots(entry.lots, entry.sale.featuredLotIds ?? [], HANG_CANDIDATES);
    return { kind, sales: [entry], mixed: false, candidates };
  }

  const withResults = wanted.filter((entry) => soldLots(entry).length > 0);
  const first = withResults[0];
  if (!first) return null;
  const mixed = withResults.length > 1;
  const candidates = pickHangLots(
    withResults.flatMap(soldLots),
    mixed ? [] : (first.sale.featuredLotIds ?? []),
  );
  return { kind, sales: withResults, mixed, candidates };
}

export function lotsLabel(count: number): string {
  return `${count} lot${count === 1 ? "" : "s"}`;
}

/** How a work's label reads when it hangs among works from other sales. */
type LabelOverride = { eyebrow: string; notes: string[] };

export function toWork(
  lot: Lot,
  sale: Sale,
  now: Date,
  override?: LabelOverride,
): HomeHangWork | null {
  const photo = hangLotPhoto(lot);
  if (!photo) return null;
  const label = hangLabelModel(lot, {
    sale,
    timeZone: sale.timeZone,
    now,
    shownFramed: photo.shownFramed,
  });
  return {
    lotId: lot.id,
    href: lotPath(lot),
    photo,
    imageAlt: artworkAlt({ title: lot.title, medium: lot.medium }),
    label: { ...label, ...override },
  };
}

function saleOfLot(plan: HangPlan): Map<string, HangSale> {
  return new Map(plan.sales.flatMap((entry) => entry.lots.map((lot) => [lot.id, entry] as const)));
}

function inThisSaleCopy(entry: HangSale, shown: number) {
  const total = Math.max(entry.lotCount, shown);
  const totalLabel = lotsLabel(total);
  return {
    title: "In this sale",
    summary: shown === total ? totalLabel : `${shown} of ${totalLabel}`,
    scaleNote: true,
    seeAll: {
      href: salePath(entry.sale),
      label: `See all ${totalLabel}`,
      tileNote: entry.sale.title,
    },
  };
}

function soldCopy(plan: HangPlan) {
  const first = plan.sales[0];
  if (!first || plan.mixed) {
    return {
      title: "Recently sold",
      summary: "From the last two sales · prices include buyer’s premium",
      scaleNote: false,
      seeAll: { href: "/archive", label: "All results" },
    };
  }
  return {
    title: plan.kind === "soldInSale" ? "Sold in this sale" : "Recently sold",
    summary: `${first.sale.title} · ${lotsLabel(soldLots(first).length)} sold · prices include buyer’s premium`,
    scaleNote: false,
    seeAll: { href: salePath(first.sale), label: "See the results" },
  };
}

/**
 * The hang section for the lots the page gave it. The title follows the home state: "In this
 * sale" while live, "Sold in this sale" once it has ended, "Recently sold" between seasons.
 * `null` when fewer than two works with photographs remain.
 */
export function buildHomeHang(
  plan: HangPlan | null,
  allocated: readonly Lot[],
  now: Date,
): HomeHangVM | null {
  const first = plan?.sales[0];
  if (!plan || !first) return null;
  const owner = saleOfLot(plan);
  const works = allocated
    .map((lot) => {
      const entry = owner.get(lot.id) ?? first;
      return toWork(
        lot,
        entry.sale,
        now,
        plan.mixed
          ? {
              eyebrow: entry.sale.title,
              notes: [formatDayMonth(entry.sale.endTime, LONDON_TIME_ZONE, now)],
            }
          : undefined,
      );
    })
    .filter((w): w is HomeHangWork => w !== null);
  if (works.length < 2) return null;

  const copy = plan.kind === "inSale" ? inThisSaleCopy(first, works.length) : soldCopy(plan);
  return { kind: plan.kind, ...copy, works };
}
