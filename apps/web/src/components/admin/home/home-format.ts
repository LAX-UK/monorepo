import type { HomeKpiEntry } from "@/lib/admin/home/home-registry";
import { DEPARTMENTS } from "@auction/domain";
import { staffShortDateFormat } from "@auction/staff-ui";
import {
  type MetricChangeUnit,
  type MetricDefinition,
  defineMetrics,
  formatMetricValue,
} from "@auction/staff-ui/charts";
import type { HomeKpiDefinition, HomeMetricsPeriod } from "@auction/validators";

/**
 * Dates, labels and units for the Home charts. Formatting of amounts, rates, days and changes is
 * the staff kit's (`@auction/staff-ui` charts); this file only chooses which unit a KPI is
 * written in and how a day or a sale is named.
 */

const WEEKDAY_DAY_MONTH = staffShortDateFormat({
  weekday: "short",
  day: "numeric",
  month: "short",
});
const DAY_MONTH = staffShortDateFormat({ day: "numeric", month: "short" });
const WEEKDAY_ONLY = staffShortDateFormat({ weekday: "short" });

/** A London day key ("2026-12-03") as a date at midday, so no zone moves it to another day. */
function dayKeyDate(at: string): Date | null {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T12:00:00Z` : at);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Thu 3 Dec" from a day key or an instant; the input itself when it cannot be read. */
export function dayLabel(at: string): string {
  const date = dayKeyDate(at);
  return date ? WEEKDAY_DAY_MONTH.format(date) : at;
}

/** "3 Dec". */
export function tickLabel(at: string): string {
  const date = dayKeyDate(at);
  return date ? DAY_MONTH.format(date) : at;
}

/** "Thu". */
export function weekdayLabel(at: string): string {
  const date = dayKeyDate(at);
  return date ? WEEKDAY_ONLY.format(date) : at;
}

const DEPARTMENT_LABELS: ReadonlyMap<string, string> = new Map(
  DEPARTMENTS.map((department) => [department.slug, department.label]),
);

/** A department's name; a slug outside the registry reads as given. */
export function departmentLabel(slug: string | null): string {
  if (slug === null) return "No department";
  return DEPARTMENT_LABELS.get(slug) ?? slug;
}

/** Days in a period, for the words around it. Not defined under By sale. */
const PERIOD_DAYS = { "7d": 7, "30d": 30, "90d": 90 } as const;

export function periodDays(period: HomeMetricsPeriod): number | null {
  return period === "sale" ? null : PERIOD_DAYS[period];
}

/** "30 days". */
export function periodWords(period: HomeMetricsPeriod): string {
  const days = periodDays(period);
  return days === null ? "the last closed sale" : `${days} days`;
}

export const HOME_PERIOD_OPTIONS: ReadonlyArray<{ period: HomeMetricsPeriod; label: string }> = [
  { period: "7d", label: "7 days" },
  { period: "30d", label: "30 days" },
  { period: "90d", label: "90 days" },
  { period: "sale", label: "By sale" },
];

/**
 * The unit a KPI's change is written in (H8): a rate moves in points, a balance of money in
 * pounds, a balance of things in a count, days in days, a ratio in hundredths, and a flow of
 * money or things as a percentage.
 */
export function changeUnitFor(definition: HomeKpiDefinition): MetricChangeUnit {
  switch (definition.unit) {
    case "rate":
      return "points";
    case "days":
      return "days";
    case "ratio":
      return "ratio";
    case "pence":
      return definition.kind === "balance" ? "pence" : "percent";
    case "count":
      return definition.kind === "balance" ? "count" : "percent";
  }
}

export function metricForEntry(entry: HomeKpiEntry): MetricDefinition {
  const { definition } = entry;
  return {
    id: entry.id,
    label: entry.label,
    kind: definition.kind,
    unit: definition.unit,
    changeUnit: changeUnitFor(definition),
    riseIsGood: definition.riseIsGood,
    capability: entry.money ? "finance access" : "dashboard access",
  };
}

/** The kit's metric registry for every Home KPI, declared once (a repeated id throws). */
export function buildHomeMetrics(entries: readonly HomeKpiEntry[]) {
  return defineMetrics(
    Object.fromEntries(entries.map((entry) => [entry.id, metricForEntry(entry)])),
  );
}

/** "£4.12m" for a basis line, from the unit the figure is in. */
export function plainValue(metric: Pick<MetricDefinition, "unit">, value: number | null): string {
  return formatMetricValue(metric, value).text;
}
