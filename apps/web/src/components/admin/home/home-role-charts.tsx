import { formatStaffTime } from "@auction/staff-ui";
import {
  COUNT_FORMAT,
  ColumnChart,
  type ColumnDatum,
  MONEY_FORMAT,
  TrendChart,
  type TrendPoint,
  formatExactMoney,
} from "@auction/staff-ui/charts";
import type { HomeMetricsDto } from "@auction/validators";
import { HOME_AGE_BUCKETS, HOME_WAITING_BUCKETS } from "@auction/validators";
import { type BuiltChart, type ChartBuildContext, plural } from "./home-chart-shared";
import { dayLabel, periodDays, tickLabel } from "./home-format";
// Role charts (H14)
// ---------------------------------------------------------------------------------------------

function periodPoints<T extends { at: string }>(
  rows: readonly T[],
  grain: "hour" | "day" | "week",
  value: (row: T) => number,
  extra: (row: T) => string | undefined = () => undefined,
): TrendPoint[] {
  return rows.map((row, index) => {
    const note = extra(row);
    return {
      heading:
        grain === "hour"
          ? `${row.at.slice(-2)}:00`
          : grain === "week"
            ? `Week ${index + 1} · from ${dayLabel(row.at)}`
            : `Day ${index + 1} · ${dayLabel(row.at)}`,
      tick: grain === "hour" ? `${row.at.slice(-2)}:00` : tickLabel(row.at),
      value: value(row),
      ...(note ? { note } : {}),
    };
  });
}

export function cashInOut(
  data: NonNullable<HomeMetricsDto["charts"]["cashInOut"]>,
  ctx: ChartBuildContext,
): BuiltChart {
  const out = data.cashOut;
  const points: TrendPoint[] = data.cashIn.map((point, index) => {
    const paidOut = out[index];
    return {
      heading: `${data.grain === "week" ? `Week ${index + 1} · from` : `Day ${index + 1} ·`} ${dayLabel(point.at)}`,
      tick: tickLabel(point.at),
      value: point.runningPence,
      ghostValue: paidOut ? paidOut.runningPence : null,
      ghostLabel: "Cash out",
    };
  });
  const last = points[points.length - 1];
  return {
    title: "Cash in and out",
    caption: `Running total, last ${periodDays(ctx.state.period) ?? 30} days`,
    legend: [
      { label: "Cash in", mark: "line" },
      { label: "Cash out", mark: "ghost" },
    ],
    empty: points.length === 0,
    body: (
      <TrendChart
        points={points}
        slots={points.length}
        ghost={out.map((point) => ({ value: point.runningPence }))}
        name="Cash in"
        tableTitle="Cash in and out"
        ghostName="Cash out"
        format={MONEY_FORMAT}
        summary={
          last
            ? `Cash in ${formatExactMoney(last.value)} and cash out ${formatExactMoney(last.ghostValue ?? 0)} so far.`
            : "No cash has moved yet."
        }
      />
    ),
  };
}

const AGE_LABELS: Readonly<Record<string, string>> = {
  d0_7: "0 to 7 days",
  d8_14: "8 to 14 days",
  d15_30: "15 to 30 days",
  d31_60: "31 to 60 days",
  d61_plus: "Over 60 days",
  d0_1: "Up to 1 day",
  d2_3: "2 to 3 days",
  d4_7: "4 to 7 days",
  d15_plus: "Over 14 days",
};

const AGE_TICKS: Readonly<Record<string, string>> = {
  d0_7: "0–7",
  d8_14: "8–14",
  d15_30: "15–30",
  d31_60: "31–60",
  d61_plus: "60+",
  d0_1: "0–1",
  d2_3: "2–3",
  d4_7: "4–7",
  d15_plus: "14+",
};

export function ageColumns(
  buckets: ReadonlyArray<{ id: string; count: number; pence?: number }>,
  order: readonly string[],
  money: boolean,
): ColumnDatum[] {
  return order.flatMap((id) => {
    const bucket = buckets.find((entry) => entry.id === id);
    if (!bucket) return [];
    return [
      {
        tick: AGE_TICKS[id] ?? id,
        heading: AGE_LABELS[id] ?? id,
        value: money ? (bucket.pence ?? 0) : bucket.count,
        tone: "past" as const,
        note: money
          ? plural(bucket.count, "invoice", "invoices")
          : plural(bucket.count, "item", "items"),
      },
    ];
  });
}

export function unpaidInvoicesByAge(
  data: NonNullable<HomeMetricsDto["charts"]["unpaidInvoicesByAge"]>,
): BuiltChart {
  const columns = ageColumns(data.buckets, HOME_AGE_BUCKETS, true);
  const total = data.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const pence = data.buckets.reduce((sum, bucket) => sum + bucket.pence, 0);
  return {
    title: "Unpaid invoices by age",
    caption: "Days since the invoice was sent",
    empty: total === 0,
    body: (
      <ColumnChart
        columns={columns}
        name="Unpaid"
        tableTitle="Unpaid invoices by age"
        format={MONEY_FORMAT}
        summary={`${plural(total, "unpaid invoice", "unpaid invoices")} worth ${formatExactMoney(pence)}, by age.`}
      />
    ),
  };
}

const STAGE_LABELS = {
  received: "Received",
  reviewed: "Reviewed",
  accepted: "Accepted",
  converted: "Converted",
} as const;

export function consignmentsFunnel(
  data: NonNullable<HomeMetricsDto["charts"]["consignmentsFunnel"]>,
): BuiltChart {
  const stages = data.stages;
  const received = stages.find((stage) => stage.id === "received")?.count ?? 0;
  const converted = stages.find((stage) => stage.id === "converted")?.count ?? 0;
  return {
    title: "Consignments funnel",
    caption: "Submissions by stage, in the period",
    empty: received === 0,
    body: (
      <ColumnChart
        columns={stages.map((stage, index) => ({
          tick: STAGE_LABELS[stage.id],
          heading: STAGE_LABELS[stage.id],
          value: stage.count,
          tone: index === stages.length - 1 ? ("current" as const) : ("past" as const),
        }))}
        name="Consignments"
        tableTitle="Consignments funnel"
        format={COUNT_FORMAT}
        summary={`${received} consignments received, ${converted} converted into lots.`}
      />
    ),
  };
}

export function tonightBidding(
  data: NonNullable<HomeMetricsDto["charts"]["tonightBidding"]>,
  now: number,
): BuiltChart {
  const SLOT_MS = 15 * 60_000;
  const columns: ColumnDatum[] = data.slots.map((slot) => {
    const start = Date.parse(slot.startsAt);
    const time = new Date(start);
    const tone = now >= start + SLOT_MS ? "past" : now >= start ? "current" : "booked";
    return {
      tick: timeLabel(time),
      heading: `${timeLabel(time)}–${timeLabel(new Date(start + SLOT_MS))}`,
      value: slot.bids,
      tone,
      note: `${plural(slot.lots, "lot", "lots")} closing`,
    };
  });
  const bids = data.slots.reduce((sum, slot) => sum + slot.bids, 0);
  return {
    title: "Where tonight's bidding is",
    caption: "Bids so far on the lots closing in each 15 minutes",
    empty: data.slots.length === 0,
    body: (
      <ColumnChart
        columns={columns}
        name="Bids"
        tableTitle="Where tonight's bidding is"
        format={COUNT_FORMAT}
        summary={`${plural(bids, "bid", "bids")} so far on the lots closing tonight.`}
      />
    ),
  };
}

export function registrations(
  data: NonNullable<HomeMetricsDto["charts"]["registrations"]>,
  ctx: ChartBuildContext,
): BuiltChart {
  const points = periodPoints(data.points, data.grain, (point) => point.runningCount);
  const last = points[points.length - 1];
  return {
    title: ctx.tonightOnly ? "Registrations for tonight" : "Registrations and approvals",
    caption: "Registrations requested, running total",
    empty: points.length === 0,
    body: (
      <TrendChart
        points={points}
        slots={points.length}
        name="Registrations, running total"
        tableTitle={ctx.tonightOnly ? "Registrations for tonight" : "Registrations and approvals"}
        format={COUNT_FORMAT}
        summary={`Registrations, running total: ${last?.value ?? 0}.`}
      />
    ),
  };
}

export function dispatch(
  data: NonNullable<HomeMetricsDto["charts"]["dispatch"]>,
  window: HomeMetricsDto["window"],
): BuiltChart {
  const today = window?.to;
  const done: ColumnDatum[] = data.points.map((point) => ({
    tick: tickLabel(point.at),
    heading: dayLabel(point.at),
    value: point.dispatched,
    tone: point.at === today ? "current" : "past",
    note: point.at === today ? "Today" : "Done",
  }));
  const ahead: ColumnDatum[] = data.bookedAhead
    .filter((day) => day.at !== today)
    .map((day) => ({
      tick: tickLabel(day.at),
      heading: dayLabel(day.at),
      value: day.count,
      tone: "booked" as const,
      note: "Booked",
    }));
  const columns = [...done, ...ahead];
  const booked = ahead.reduce((sum, column) => sum + column.value, 0);
  return {
    title: "Dispatch and collection by day",
    caption: "Done, today and booked",
    legend: [
      { label: "Done", mark: "subtle" },
      { label: "Today", mark: "ink" },
      { label: "Booked", mark: "outline" },
    ],
    empty: columns.length === 0,
    body: (
      <ColumnChart
        columns={columns}
        name="Lots"
        tableTitle="Dispatch and collection by day"
        format={COUNT_FORMAT}
        summary={`${plural(
          done.reduce((s, c) => s + c.value, 0),
          "lot",
          "lots",
        )} done and ${booked} booked for the days ahead.`}
      />
    ),
  };
}

export function waitingByAge(
  data: NonNullable<HomeMetricsDto["charts"]["waitingByAge"]>,
): BuiltChart {
  const total = data.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return {
    title: "Waiting by age",
    caption: "Days since the lot was ready",
    empty: total === 0,
    body: (
      <ColumnChart
        columns={ageColumns(data.buckets, HOME_WAITING_BUCKETS, false)}
        name="Waiting"
        tableTitle="Waiting by age"
        format={COUNT_FORMAT}
        summary={`${plural(total, "lot", "lots")} waiting, by age.`}
      />
    ),
  };
}

export function caseFlow(data: NonNullable<HomeMetricsDto["charts"]["caseFlow"]>): BuiltChart {
  const opened = data.points.map((point) => ({ value: point.opened }));
  const points: TrendPoint[] = data.points.map((point, index) => ({
    heading:
      data.grain === "week"
        ? `Week ${index + 1} · from ${dayLabel(point.at)}`
        : `Day ${index + 1} · ${dayLabel(point.at)}`,
    tick: tickLabel(point.at),
    value: point.opened,
    ghostValue: point.closed,
    ghostLabel: "Closed",
  }));
  const openedTotal = opened.reduce((sum, point) => sum + point.value, 0);
  const closedTotal = data.points.reduce((sum, point) => sum + point.closed, 0);
  return {
    title: "Cases opened and closed",
    caption: `One point a ${data.grain}`,
    legend: [
      { label: "Opened", mark: "line" },
      { label: "Closed", mark: "ghost" },
    ],
    empty: points.length === 0,
    body: (
      <TrendChart
        points={points}
        slots={points.length}
        ghost={data.points.map((point) => ({ value: point.closed }))}
        name="Opened"
        tableTitle="Cases opened and closed"
        ghostName="Closed"
        format={COUNT_FORMAT}
        summary={`${openedTotal} cases opened and ${closedTotal} closed in the period.`}
      />
    ),
  };
}

export function openCasesByAge(
  data: NonNullable<HomeMetricsDto["charts"]["openCasesByAge"]>,
): BuiltChart {
  const total = data.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return {
    title: "Open cases by age",
    caption: "Days since the case was opened",
    empty: total === 0,
    body: (
      <ColumnChart
        columns={ageColumns(data.buckets, HOME_AGE_BUCKETS, false)}
        name="Open cases"
        tableTitle="Open cases by age"
        format={COUNT_FORMAT}
        summary={`${plural(total, "case", "cases")} open, by age.`}
      />
    ),
  };
}

export function timeLabel(date: Date): string {
  return formatStaffTime(date);
}
