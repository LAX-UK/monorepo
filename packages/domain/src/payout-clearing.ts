import {
  LONDON_WORKING_CALENDAR,
  type WorkingCalendar,
  isWorkingDay,
  localDateKey,
  localDateOf,
} from "./working-hours.js";

/**
 * When a sale may join a seller's open payout, and by when the seller must be paid.
 *
 * Dates are London calendar dates written "YYYY-MM-DD". Public API:
 * - `payoutPreparationBlockers(settings)`: the settings still unset; while any is, nothing is
 *   prepared and no sale joins a payout.
 * - `clearingFor({ method, paidOn }, settings)`: the sale's cleared date and pay-by date, or
 *   `not_preparable` with what is unset. `clearingForInstant({ method, paidAt }, settings)` does
 *   the same for a captured payment, taking its London date first (`londonDateOfInstant`).
 * - `evaluateJoin(facts, today)`: whether a sale joins the open payout today, with every reason it
 *   does not (still clearing, dispute open, held by seller terms, settings unset).
 * - `lineJoinsAtOnce(kind)`: refund, dispute and adjustment lines join whatever the hold.
 * - `addBusinessDays(date, days, calendar?)`: the date `days` working days after `date`.
 * - `earliestPayBy(dates)`: the payout's pay-by date, the earliest of its lines'.
 * - `payByStanding(payBy, today)`: `late`, `near` (within the alert lead) or `ok`, with the days.
 *
 * The hold is counted in calendar days from the day the buyer's payment is dated; the settlement
 * period is counted in working days on the London calendar (weekends and England and Wales bank
 * holidays are not counted).
 */
export const PAYOUT_PAYMENT_METHODS = [
  "stripe",
  "recorded_bank_transfer",
  "private_sale_bank_reference",
] as const;
export type PayoutPaymentMethod = (typeof PAYOUT_PAYMENT_METHODS)[number];

/** Which date the settlement period runs from. */
export type SettlementStart = "payment_date" | "cleared_date";

export type PayoutClearingSettings = {
  /** Days a payment is held before its sale can join a payout; `null` while not set. */
  holdDays: Readonly<Record<PayoutPaymentMethod, number | null>>;
  /** Working days the seller terms allow for settlement; `null` while not set. */
  settlementPeriodBusinessDays: number | null;
  settlementStart: SettlementStart | null;
};

export type PreparationBlocker =
  | { code: "hold_unset"; method: PayoutPaymentMethod }
  | { code: "settlement_period_unset" }
  | { code: "settlement_start_unset" };

const isWholeDays = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 0;

/** Every setting a preparation step needs that is still unset (or not a whole number of days). */
export function payoutPreparationBlockers(settings: PayoutClearingSettings): PreparationBlocker[] {
  const blockers: PreparationBlocker[] = [];
  for (const method of PAYOUT_PAYMENT_METHODS) {
    if (!isWholeDays(settings.holdDays[method])) blockers.push({ code: "hold_unset", method });
  }
  if (!isWholeDays(settings.settlementPeriodBusinessDays)) {
    blockers.push({ code: "settlement_period_unset" });
  }
  if (settings.settlementStart === null) blockers.push({ code: "settlement_start_unset" });
  return blockers;
}

type DateParts = { year: number; month: number; day: number };

function parseDate(date: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError(`Not a calendar date: ${date}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function toKey(parts: DateParts): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${String(parts.year).padStart(4, "0")}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** The calendar date `days` after `date` (before it when negative). */
export function addCalendarDays(date: string, days: number): string {
  const { year, month, day } = parseDate(date);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return toKey({
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  });
}

/**
 * The date `days` working days after `date`. The start day itself is never counted, so a
 * start on a weekend or bank holiday counts from the next working day.
 */
export function addBusinessDays(
  date: string,
  days: number,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): string {
  if (!Number.isInteger(days) || days < 0) throw new RangeError("days must be a whole number");
  let current = date;
  let remaining = days;
  while (remaining > 0) {
    current = addCalendarDays(current, 1);
    if (isWorkingDay(calendar, parseDate(current))) remaining -= 1;
  }
  return current;
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
function daysBetween(from: string, to: string): number {
  const a = parseDate(from);
  const b = parseDate(to);
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  );
}

export type ClearingInput = {
  method: PayoutPaymentMethod;
  /** The day the payment counts from: captured, received or recorded (London date). */
  paidOn: string;
};

export type Clearing =
  | { status: "ok"; paidOn: string; clearedOn: string; payBy: string }
  | { status: "not_preparable"; blockers: PreparationBlocker[] };

/**
 * The cleared date (the day the hold ends) and the pay-by date of one payment. `not_preparable`
 * while any clearing setting is unset, so nothing is paid on a guessed value.
 */
export function clearingFor(
  input: ClearingInput,
  settings: PayoutClearingSettings,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): Clearing {
  const blockers = payoutPreparationBlockers(settings);
  const hold = settings.holdDays[input.method];
  const period = settings.settlementPeriodBusinessDays;
  if (
    blockers.length > 0 ||
    !isWholeDays(hold) ||
    !isWholeDays(period) ||
    settings.settlementStart === null
  ) {
    return { status: "not_preparable", blockers };
  }
  const clearedOn = addCalendarDays(input.paidOn, hold);
  const start = settings.settlementStart === "payment_date" ? input.paidOn : clearedOn;
  return {
    status: "ok",
    paidOn: input.paidOn,
    clearedOn,
    payBy: addBusinessDays(start, period, calendar),
  };
}

/**
 * The London calendar date of an instant, as "YYYY-MM-DD": the day a captured payment counts from.
 * A payment at 23:30 UTC in summer is already the next day in London, and at 23:30 UTC in winter
 * it is not, so every payment instant goes through here before it is counted.
 */
export function londonDateOfInstant(
  instant: Date,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): string {
  return localDateKey(localDateOf(instant, calendar.timeZone));
}

/** `clearingFor` for a payment known by its instant (a Stripe capture), not by a date. */
export function clearingForInstant(
  input: { method: PayoutPaymentMethod; paidAt: Date },
  settings: PayoutClearingSettings,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): Clearing {
  return clearingFor(
    { method: input.method, paidOn: londonDateOfInstant(input.paidAt, calendar) },
    settings,
    calendar,
  );
}

export type JoinFacts = {
  clearing: Clearing;
  disputeOpen: boolean;
  /** Why the seller terms hold the sale (unsigned agreement, VAT treatment not set), if they do. */
  termsHeldReason: string | null;
};

export type JoinBlocker =
  | { code: "settings_unset"; blockers: PreparationBlocker[] }
  | { code: "clearing"; clearsOn: string }
  | { code: "dispute_open" }
  | { code: "terms_held"; reason: string };

export type JoinDecision = { joins: true } | { joins: false; blockers: JoinBlocker[] };

/** Whether a sale joins the seller's open payout on `today`, with every reason it does not. */
export function evaluateJoin(facts: JoinFacts, today: string): JoinDecision {
  const blockers: JoinBlocker[] = [];
  if (facts.clearing.status === "not_preparable") {
    blockers.push({ code: "settings_unset", blockers: facts.clearing.blockers });
  } else if (facts.clearing.clearedOn > today) {
    blockers.push({ code: "clearing", clearsOn: facts.clearing.clearedOn });
  }
  if (facts.disputeOpen) blockers.push({ code: "dispute_open" });
  if (facts.termsHeldReason !== null) {
    blockers.push({ code: "terms_held", reason: facts.termsHeldReason });
  }
  return blockers.length === 0 ? { joins: true } : { joins: false, blockers };
}

/** Refund, dispute and adjustment lines join at once, so money owed back is never delayed. */
export function lineJoinsAtOnce(kind: string): boolean {
  return kind !== "sale";
}

/** The payout's pay-by date: the earliest of its lines' (held lines are not on a payout). */
export function earliestPayBy(dates: ReadonlyArray<string | null>): string | null {
  const known = dates.filter((date): date is string => date !== null);
  return known.length === 0 ? null : known.reduce((a, b) => (b < a ? b : a));
}

export type PayByStanding =
  | { standing: "late"; daysLate: number }
  | { standing: "near"; daysLeft: number }
  | { standing: "ok"; daysLeft: number };

/**
 * Where a pay-by date stands on `today`: late once passed, near within `leadBusinessDays`
 * working days (the alert setting, 2 by default), otherwise ok. Days are calendar days, as staff
 * read them ("in 2 days", "3 days late").
 */
export function payByStanding(
  payBy: string,
  today: string,
  leadBusinessDays = 2,
  calendar: WorkingCalendar = LONDON_WORKING_CALENDAR,
): PayByStanding {
  if (payBy < today) return { standing: "late", daysLate: daysBetween(payBy, today) };
  const daysLeft = daysBetween(today, payBy);
  const nearFrom = addBusinessDays(today, leadBusinessDays, calendar);
  return payBy <= nearFrom ? { standing: "near", daysLeft } : { standing: "ok", daysLeft };
}
