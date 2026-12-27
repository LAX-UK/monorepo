import { countdownDisplay, formatCountdownUnits } from "@auction/domain";

const HOUR_MS = 3_600_000;

/** The surface whose rule the strip follows: seconds through the final hour, a date beyond seven days. */
const COUNTDOWN_SURFACE = "card" as const;

export type LiveStatusInput = {
  /** The lot closing now, once lots have started to close. */
  lot?: { number: number; of: number } | undefined;
  /** When the first lot closes (ISO), before any lot has started closing. */
  firstLotClosesAt?: string | undefined;
  /** When lots start to close, already formatted: "18:00 GMT" or the dated form. */
  closesFrom?: string | undefined;
};

export type LiveStatus = {
  text: string;
  /** The counting part alone, for the fixed-width figure; absent when no count is shown. */
  figure?: { lead: string; value: string; tail: string; widthCh: number };
  /** True for the states a screen reader is told about as they happen. */
  announce: boolean;
};

const count = new Intl.NumberFormat("en-GB");

/**
 * Where a sale is, in words, for a given server time: "Lot 17 of 180 · closing now" once lots
 * close; before that "First lot closes in 42m 08s · 18:00 GMT" with seconds through the final
 * hour and minutes above it, the date alone beyond seven days, and "First lot closing now" at zero.
 * The words and thresholds come from the shared countdown rule, so the strip counts as the lot
 * cards do.
 */
export function liveStatus(input: LiveStatusInput, nowMs: number): LiveStatus {
  if (input.lot) {
    const text = `Lot ${count.format(input.lot.number)} of ${count.format(input.lot.of)} · closing now`;
    return { text, announce: true };
  }
  if (!input.firstLotClosesAt) return { text: "Live now", announce: false };
  const msLeft = Date.parse(input.firstLotClosesAt) - nowMs;
  const display = countdownDisplay(COUNTDOWN_SURFACE, msLeft);
  const from = input.closesFrom ? ` · ${input.closesFrom}` : "";
  if (display.kind === "date") {
    return {
      text: input.closesFrom ? `First lot closes ${input.closesFrom}` : "First lot closes later",
      announce: false,
    };
  }
  if (display.kind !== "counting") return { text: "First lot closing now", announce: true };
  const value = formatCountdownUnits(msLeft, { seconds: msLeft < HOUR_MS });
  const lead = "First lot closes in ";
  return {
    text: `${lead}${value}${from}`,
    figure: { lead, value, tail: from, widthCh: msLeft < HOUR_MS ? 7 : value.length },
    announce: false,
  };
}
