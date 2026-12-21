import {
  DEFAULT_HOME_METRICS_PERIOD,
  HOME_ALL_DEPARTMENTS,
  HOME_METRICS_PERIODS,
  type HomeMetricsPeriod,
  homeMetricsDepartmentSchema,
} from "@auction/validators";
import { z } from "zod";

/**
 * Home's period and departments live in the URL (`/admin?period=7d&dept=watches&salesDept=motor-cars`), so a link keeps
 * them, the back button restores them and a page can be shared. This is the one place that reads
 * them and the one place that writes them. A link that changes one keeps the others: pass the
 * whole state with the one value changed.
 */

export const ADMIN_HOME_PATH = "/admin";

export type HomeUrlState = {
  period: HomeMetricsPeriod;
  /** A department slug, or "all": the KPI band and charts' department. */
  dept: string;
  /** A department slug, or "all": the Sales block's own filter (`salesDept`), separate from `dept`. */
  salesDept: string;
};

export const DEFAULT_HOME_URL_STATE: HomeUrlState = {
  period: DEFAULT_HOME_METRICS_PERIOD,
  dept: HOME_ALL_DEPARTMENTS,
  salesDept: HOME_ALL_DEPARTMENTS,
};

export type HomeSearchParams = Record<string, string | string[] | undefined>;

/** The first value of a repeated key: `?period=7d&period=90d` reads as `7d`. */
function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const periodSchema = z.enum(HOME_METRICS_PERIODS);

/**
 * Reads the URL's state. Each value is checked on its own, so one bad value never throws away the
 * other: an unknown period falls back to the default (or the remembered choice) and an unknown
 * department to All.
 */
export function parseHomeUrlState(
  params: HomeSearchParams,
  fallback: HomeUrlState = DEFAULT_HOME_URL_STATE,
): HomeUrlState {
  const period = periodSchema.safeParse(first(params.period));
  const dept = homeMetricsDepartmentSchema.safeParse(first(params.dept));
  const salesDept = homeMetricsDepartmentSchema.safeParse(first(params.salesDept));
  return {
    period: period.success ? period.data : fallback.period,
    dept: dept.success ? dept.data : fallback.dept,
    salesDept: salesDept.success ? salesDept.data : fallback.salesDept,
  };
}

/**
 * The link to Home with a state. A value that is given is always written, even when it equals the
 * default: a missing value falls back to the person's remembered choice, so leaving it out would
 * make the default unreachable. Only a value not given is left out (the nav's plain `/admin`);
 * `extra` carries any other query the page keeps (such as `item`).
 */
export function buildHomeHref(
  state: Partial<HomeUrlState> = {},
  extra: Readonly<Record<string, string | undefined>> = {},
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && key !== "period" && key !== "dept" && key !== "salesDept")
      query.set(key, value);
  }
  if (state.period) query.set("period", state.period);
  if (state.dept) query.set("dept", state.dept);
  if (state.salesDept) query.set("salesDept", state.salesDept);
  const search = query.toString();
  return search ? `${ADMIN_HOME_PATH}?${search}` : ADMIN_HOME_PATH;
}

/** Is this the state the link would show? For `aria-current` on the period and department links. */
export function isCurrentHomeState(a: HomeUrlState, b: Partial<HomeUrlState>): boolean {
  return (
    (b.period === undefined || a.period === b.period) &&
    (b.dept === undefined || a.dept === b.dept) &&
    (b.salesDept === undefined || a.salesDept === b.salesDept)
  );
}
