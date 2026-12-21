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

/**
 * What each Home chart draws from the series API: its title, caption, legend, the kit chart and
 * the words for its summary. A chart whose data is empty says so through the card's empty state;
 * a chart the response did not carry (though the person may see it) is an error for that card
 * alone. Money appears only in the money charts, which the model leaves out without finance.
 */

export type ChartBuildContext = {
  state: HomeUrlState;
  /** Whether this card carries the department filter (H11). */
  departmentFilter: boolean;
  /** The clerk's band is tonight only: its registrations chart is "for tonight". */
  tonightOnly: boolean;
  Link: LinkComponent;
};

export type BuiltChart = Pick<ChartCardProps, "title" | "caption" | "legend"> & {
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
    { label: "All", href: buildHomeHref({ period: state.period, dept: "all" }) },
    ...DEPARTMENTS.map((department) => ({
      label: department.label,
      href: buildHomeHref({ period: state.period, dept: department.slug }),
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

export function saleHeading(sale: HomeMetricsSaleRef): string {
  return `${sale.title} · ${departmentLabel(sale.department)} · ${dayLabel(sale.endedAt)}`;
}

// ---------------------------------------------------------------------------------------------
