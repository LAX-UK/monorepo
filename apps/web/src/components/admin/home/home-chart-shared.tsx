import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import { DEPARTMENTS } from "@auction/domain";
import {
  type ChartCardProps,
  type ChartFilter,
  type ValueFormat,
  formatMetricValue,
  metricChange,
} from "@auction/staff-ui/charts";
import type { LinkComponent } from "@auction/ui/lax/link";
import type { HomeMetricsSaleRef } from "@auction/validators";
import { dayLabel, departmentLabel } from "./home-format";

/** The context and helpers the Home chart builders share. */

export type ChartBuildContext = {
  state: HomeUrlState;
  /** Whether this card carries the department filter (H11). */
  departmentFilter: boolean;
  /** The clerk's band is tonight only: its registrations chart is "for tonight". */
  tonightOnly: boolean;
  Link: LinkComponent;
};

/** What the Sales list and the sale header call a sale that runs on ATG. */
export const ATG_SALE_LABEL = "On ATG";

/** The quiet caption line on a figure that counts results of sales run on ATG. */
export const ATG_INCLUDED_NOTE = "Includes ATG sales";

/** `caption`, with "Includes ATG sales" after it when the figure counts ATG results. */
export function withAtgNote(caption: string, includesAtg: boolean | undefined): string {
  return includesAtg ? `${caption} · ${ATG_INCLUDED_NOTE}` : caption;
}

export type BuiltChart = Pick<
  ChartCardProps,
  "title" | "caption" | "legend" | "emptyText" | "emptyDetail"
> & {
  /** Nothing to draw yet: the card shows "No trend yet". */
  empty: boolean;
  body: React.ReactNode;
};

export const RATE_FORMAT: ValueFormat = {
  compact: (value) => formatMetricValue({ unit: "rate" }, value).text,
  exact: (value) => formatMetricValue({ unit: "rate" }, value).text,
};

export const HAMMER_METRIC = { changeUnit: "percent", riseIsGood: true } as const;
export const SELL_THROUGH_METRIC = { changeUnit: "points", riseIsGood: true } as const;

/** One department link per entry, in the registry's order, after All. */
export function departmentFilters(state: HomeUrlState): ChartFilter[] {
  return [
    { label: "All", href: buildHomeHref({ ...state, dept: "all" }) },
    ...DEPARTMENTS.map((department) => ({
      label: department.label,
      href: buildHomeHref({ ...state, dept: department.slug }),
      ...(state.dept === department.slug ? { current: true } : {}),
    })),
  ].map((filter, index) =>
    index === 0 && state.dept === "all" ? { ...filter, current: true } : filter,
  );
}

export function percent(basisPoints: number | null): number | null {
  return basisPoints === null ? null : basisPoints / 100;
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "up 21%", "down 3%", or "level with" for one figure against another. */
export function against(current: number, before: number | null | undefined, what: string): string {
  const change = metricChange(HAMMER_METRIC, current, before);
  if (!change) return "";
  if (change.direction === "flat") return `, level with ${what}`;
  return `, ${change.direction} ${change.exact} on ${what}`;
}

/** "Sale · Department · 28 Nov", then "On ATG" (the selling-platform badge's label) for an ATG sale. */
export function saleHeading(sale: HomeMetricsSaleRef): string {
  const heading = `${sale.title} · ${departmentLabel(sale.department)} · ${dayLabel(sale.endedAt)}`;
  return sale.platform === "atg" ? `${heading} · ${ATG_SALE_LABEL}` : heading;
}
