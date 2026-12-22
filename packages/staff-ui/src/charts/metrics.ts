/**
 * The metric registry type and the rules that turn two numbers into a headline and a change.
 * Every KPI the staff pages show is declared once with `defineMetrics`, so its label, its unit,
 * the unit its change is written in, whether a rise is good news and the capability that lets a
 * person see it live in one place. Amounts are whole pence; rates are basis points (6,240 is
 * 62.4%); days are tenths of a day; ratios are hundredths (312 is 3.12). Formatting is done here and nowhere else, so a number never reads two ways.
 */

/** How a metric's value is written. */
export type MetricUnit = "count" | "rate" | "pence" | "days" | "ratio";

/** How the change against the comparison is written. */
export type MetricChangeUnit = "percent" | "points" | "pence" | "count" | "days" | "ratio";

export type MetricDefinition<Capability extends string = string> = {
  /** Stable key, also used in URLs and tests: "hammer_total". */
  id: string;
  /** "Hammer total". */
  label: string;
  /**
   * `flow` is what happened over the period (a running total, compared with the period before).
   * `balance` is how much there is now (marked "now", compared with the same balance earlier).
   */
  kind: "flow" | "balance";
  unit: MetricUnit;
  /**
   * The unit the change is written in: a rate moves in points, an amount in pounds, a count in a
   * count. The inputs are in the contract's integers (basis points, pence, tenths of a day, hundredths for a ratio).
   */
  changeUnit: MetricChangeUnit;
  /** Whether a rise is good news. Never decided by colour alone: the arrow says it. */
  riseIsGood: boolean;
  /** The permission needed to see it, as the app names it ("finance.read"). */
  capability: Capability;
};

/** Declare a registry: keeps each entry's literal id and rejects a repeated one. */
export function defineMetrics<const T extends Readonly<Record<string, MetricDefinition>>>(
  metrics: T,
): T {
  const seen = new Set<string>();
  for (const [key, metric] of Object.entries(metrics)) {
    if (metric.id !== key) throw new Error(`Metric "${key}" must have the id "${key}"`);
    if (seen.has(metric.id)) throw new Error(`Metric "${metric.id}" is declared twice`);
    seen.add(metric.id);
  }
  return metrics;
}

const MINUS = "\u2212";
const POUND = "£";

const WHOLE = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

/** Whole pounds from pence, rounded half away from zero (so −0.5 and 0.5 mirror each other). */
function poundsFromPence(pence: number): number {
  const rounded = Math.round(Math.abs(pence) / 100);
  return pence < 0 ? -rounded : rounded;
}

/** The sign for a figure shown with its sign spelled out, as a true minus. */
function signed(value: number, text: string): string {
  return value < 0 ? `${MINUS}${text}` : text;
}

/**
 * The exact amount, whole pounds with grouping and no pence: "£2,104,500", "−£412". For
 * tooltips, tables and screen-reader labels, where the compact form would lose figures.
 * Not a price: use `formatStaffMoney` where pence matter.
 */
export function formatExactMoney(pence: number): string {
  if (!Number.isFinite(pence)) return "—";
  const pounds = poundsFromPence(pence);
  return signed(pounds, `${POUND}${WHOLE.format(Math.abs(pounds))}`);
}

const COMPACT_FROM_POUNDS = 10_000;

const SUFFIXES = [
  { power: 1e9, suffix: "bn" },
  { power: 1e6, suffix: "m" },
  { power: 1e3, suffix: "k" },
] as const;

/** `value` to three significant figures as text: 4.86, 41.2, 412. Always three digits. */
function threeSignificant(value: number): string {
  let digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  let text = value.toFixed(digits);
  // Rounding can carry into a longer number (9.996 -> "10.00"): drop a decimal to keep three.
  while (digits > 0 && Number(text) >= 10 ** (3 - digits)) {
    digits -= 1;
    text = value.toFixed(digits);
  }
  return text;
}

/**
 * A headline amount: whole pounds in full below £10,000 ("£8,450"), then three significant
 * figures with a suffix ("£86.4k", "£412k", "£4.86m", "£1.23bn"). Never any pence. A value that
 * rounds up into the next unit moves up with it ("£999,600" is "£1.00m", not "£1000k"). The
 * exact amount belongs in the tooltip, the table and the screen-reader label
 * (`formatExactMoney`).
 */
export function formatCompactMoney(pence: number): string {
  if (!Number.isFinite(pence)) return "—";
  const pounds = poundsFromPence(pence);
  const abs = Math.abs(pounds);
  if (abs < COMPACT_FROM_POUNDS) return signed(pounds, `${POUND}${WHOLE.format(abs)}`);
  for (let index = 0; index < SUFFIXES.length; index += 1) {
    const unit = SUFFIXES[index];
    if (!unit || abs < unit.power) continue;
    let text = threeSignificant(abs / unit.power);
    // 999.6k reads "1000k" at three figures: take the next unit up instead.
    const next = SUFFIXES[index - 1];
    if (next && Number(text) >= 1000) {
      text = threeSignificant(abs / next.power);
      return signed(pounds, `${POUND}${text}${next.suffix}`);
    }
    return signed(pounds, `${POUND}${text}${unit.suffix}`);
  }
  return signed(pounds, `${POUND}${WHOLE.format(abs)}`);
}

/** Thousands separators for a count: "1,250". */
function formatCount(value: number): string {
  return signed(value, WHOLE.format(Math.abs(Math.round(value))));
}

/** One decimal at most, none when whole: "3", "2.4". */
function formatOneDecimal(value: number): string {
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return signed(
    value,
    new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(rounded),
  );
}

/** A rate such as sell-through, from basis points: 6,240 is "62.4%". */
function formatRate(basisPoints: number): string {
  return `${formatOneDecimal(basisPoints / 100)}%`;
}

/** Days from tenths of a day: 15 is "1.5 days". */
function formatDays(tenths: number): string {
  const value = tenths / 10;
  const text = formatOneDecimal(value);
  return `${text} ${Math.abs(Math.round(value * 10) / 10) === 1 ? "day" : "days"}`;
}

/** A ratio from hundredths, always two decimals: 312 is "3.12", 50 is "0.50". */
function formatRatio(hundredths: number): string {
  const value = hundredths / 100;
  return signed(
    value,
    new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      Math.abs(value),
    ),
  );
}

/** A metric's value as shown ("£412k") and as spoken or hovered ("£412,380"). */
export function formatMetricValue(
  metric: Pick<MetricDefinition, "unit">,
  value: number | null,
): { text: string; exact: string } {
  if (value === null || !Number.isFinite(value)) return { text: "—", exact: "No data" };
  switch (metric.unit) {
    case "pence":
      return { text: formatCompactMoney(value), exact: formatExactMoney(value) };
    case "rate":
      return { text: formatRate(value), exact: formatRate(value) };
    case "days":
      return { text: formatDays(value), exact: formatDays(value) };
    case "ratio":
      return { text: formatRatio(value), exact: formatRatio(value) };
    case "count": {
      const text = formatCount(value);
      return { text, exact: text };
    }
  }
}

export type MetricChangeTone = "good" | "bad" | "neutral";

export type MetricChange = {
  /** The signed change in `unit` (percent, points and days to one decimal; ratio to two; pence in pence). */
  value: number;
  unit: MetricChangeUnit;
  direction: "up" | "down" | "flat";
  /** Good or bad news by the metric's `riseIsGood`; neutral when nothing moved. */
  tone: MetricChangeTone;
  /** What the chip shows beside the arrow: "21%", "3.2 pts", "£86.4k", "3", "1.5 days". */
  text: string;
  /** The exact form, for the tooltip and the screen reader. */
  exact: string;
  /** "Up 21%, better" / "Down 3.2 pts, worse" / "No change". */
  spoken: string;
};

/**
 * Compare a metric with the period (or sale, or earlier balance) before it. Returns `null`
 * when there is nothing to compare with: either figure missing, or a percentage change from
 * zero, which has no meaningful size. The change is written in the metric's own `changeUnit`.
 * A change that rounds to nothing in that unit is "flat" and neutral, so a chip never says
 * "up 0%". Green or red follows whether the move is good or bad, not which way it points.
 */
export function metricChange(
  metric: Pick<MetricDefinition, "changeUnit" | "riseIsGood">,
  current: number | null | undefined,
  previous: number | null | undefined,
): MetricChange | null {
  if (
    current === null ||
    current === undefined ||
    previous === null ||
    previous === undefined ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous)
  ) {
    return null;
  }
  const unit = metric.changeUnit;
  let raw: number;
  if (unit === "percent") {
    if (previous === 0) return null;
    raw = ((current - previous) / Math.abs(previous)) * 100;
  } else {
    raw = current - previous;
    // Rates arrive in basis points and days in tenths: a change is written in points and days.
    if (unit === "points") raw /= 100;
    else if (unit === "days") raw /= 10;
    else if (unit === "ratio") raw /= 100;
  }
  const value = roundChange(unit, raw);
  const { text, exact } = formatChange(unit, value);
  if (value === 0) {
    return {
      value: 0,
      unit,
      direction: "flat",
      tone: "neutral",
      text: formatChange(unit, 0).text,
      exact: formatChange(unit, 0).exact,
      spoken: "No change",
    };
  }
  const direction = value > 0 ? "up" : "down";
  const good = value > 0 === metric.riseIsGood;
  const tone: MetricChangeTone = good ? "good" : "bad";
  return {
    value,
    unit,
    direction,
    tone,
    text,
    exact,
    spoken: `${direction === "up" ? "Up" : "Down"} ${exact}, ${good ? "better" : "worse"}`,
  };
}

/** The change rounded the way it is written, so "flat" means it would read as zero. */
function roundChange(unit: MetricChangeUnit, raw: number): number {
  switch (unit) {
    case "percent":
      // Whole percent from 10%, one decimal below, so 0.4% is not shown as 0%.
      return Math.abs(raw) >= 10 ? Math.round(raw) : Math.round(raw * 10) / 10;
    case "points":
    case "days":
      return Math.round(raw * 10) / 10;
    case "pence":
      // Money moves in pence; zero only when no whole pound moved.
      return poundsFromPence(raw) === 0 ? 0 : raw;
    case "count":
      return Math.round(raw);
    case "ratio":
      return Math.round(raw * 100) / 100;
  }
}

function formatChange(unit: MetricChangeUnit, value: number): { text: string; exact: string } {
  const abs = Math.abs(value);
  switch (unit) {
    case "percent": {
      const text = `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(abs)}%`;
      return { text, exact: text };
    }
    case "points": {
      const text = `${formatOneDecimal(abs)} pts`;
      return { text, exact: text };
    }
    case "pence":
      return { text: formatCompactMoney(abs), exact: formatExactMoney(abs) };
    case "count": {
      const text = WHOLE.format(abs);
      return { text, exact: text };
    }
    case "days": {
      const text = formatDays(abs * 10);
      return { text, exact: text };
    }
    case "ratio": {
      const text = formatRatio(abs * 100);
      return { text, exact: text };
    }
  }
}
