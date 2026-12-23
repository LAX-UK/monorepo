import {
  formatDate,
  formatDateRange,
  formatMoment,
  formatRelative,
  formatWhen,
} from "@auction/datetime";
import { formatMajorMoney, formatMoney } from "@auction/ui";
import { KIT_NOW, KIT_ZONE } from "./kit-fixtures.js";
import { KitSection, KitState } from "./kit-frame.js";

const MARCH_20 = new Date("2026-03-20T18:00:00Z");
const MARCH_16 = new Date("2026-03-16T09:30:00Z");
const MARCH_12 = new Date("2026-03-12T10:00:00Z");

const MONEY: ReadonlyArray<[string, string]> = [
  ["Pence to pounds", formatMoney(125_000)],
  ["Whole pounds", formatMoney(125_000, { whole: true })],
  ["Major units", formatMajorMoney(48.5)],
  ["Negative (refund)", formatMoney(-2_000)],
  ["Zero", formatMoney(0)],
  ["Euro", formatMoney(500, { currency: "EUR" })],
];

const DATES: ReadonlyArray<[string, string]> = [
  ["Date", formatDate(MARCH_20, KIT_ZONE)],
  ["Date, long month", formatDate(MARCH_20, KIT_ZONE, { month: "long" })],
  ["Date and time, near", formatMoment(MARCH_16, KIT_ZONE, KIT_NOW)],
  ["Date, no time", formatMoment(MARCH_20, KIT_ZONE, KIT_NOW, { time: false })],
  ["Range", formatDateRange(MARCH_16, MARCH_20, KIT_ZONE)],
  ["When", formatWhen(MARCH_20, KIT_ZONE, KIT_NOW)],
  ["Relative, past", formatRelative(MARCH_12, KIT_ZONE, KIT_NOW)],
];

function Rows({ rows }: { rows: ReadonlyArray<[string, string]> }) {
  return (
    <dl className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-x-4 gap-y-1 text-lax-14">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-lax-muted">{label}</dt>
          <dd className="m-0 font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SheetFormats() {
  return (
    <KitSection
      id="client-kit-formats"
      title="Money and date formats"
      description="The one way amounts and dates are written in the client products: en-GB, a true minus sign, sentence-case months, London time unless the person's zone is known. The sheet is drawn at a fixed date so it never changes."
    >
      <KitState label="Money">
        <Rows rows={MONEY} />
      </KitState>
      <KitState label="Dates and times">
        <Rows rows={DATES} />
      </KitState>
    </KitSection>
  );
}
