/**
 * Rules for the "Closing starts today" email to people watching lots in a sale run on the partner
 * platform. LAX knows neither the live closing times nor anyone's bids there, so the one email
 * goes at 09:00 UK time on the day the sale's first lot closes, or at 09:00 the day before when
 * closing starts too early for that.
 */
import {
  LONDON_TIME_ZONE,
  addCalendarKeyDays,
  dayKey,
  instantToWallClock,
  wallClockToInstant,
} from "@auction/datetime";
import { SALE_PLATFORM_WORDS } from "./sale-platform-words.js";

/**
 * The email's switch, off until it is approved to send. Turning it on starts the email and adds
 * its line to the setting below; nothing else has to change.
 */
export const PARTNER_CLOSING_TODAY_EMAIL_ON: boolean = false;

/** The name of the alert this email belongs to: the settings row and the email's footer say it. */
export const CLOSING_SOON_ALERT_NAME = "Lot closing soon";

/** When it goes, on the London clock. */
export const PARTNER_CLOSING_TODAY_SEND_TIME = "09:00";

/** The send time on a London day. It never falls in a clock change, which happens overnight. */
function sendMomentOn(day: string): Date {
  const sendAt = wallClockToInstant(day, PARTNER_CLOSING_TODAY_SEND_TIME, LONDON_TIME_ZONE);
  return sendAt.ok ? sendAt.instant : new Date(Number.NaN);
}

/**
 * From 09:00 UK time on the day the first lot closes, until lots start closing. A sale that
 * starts closing by 09:00 leaves no time on the day, so it is due from 09:00 the day before.
 */
export function isPartnerClosingTodayDue(firstClose: Date, now: Date): boolean {
  if (now.getTime() >= firstClose.getTime()) return false;
  const closeDay = dayKey(firstClose, LONDON_TIME_ZONE);
  const sameDay = sendMomentOn(closeDay);
  const opens =
    firstClose.getTime() > sameDay.getTime()
      ? sameDay
      : sendMomentOn(addCalendarKeyDays(closeDay, -1));
  return now.getTime() >= opens.getTime();
}

/**
 * The latest first close worth reading at `now`: 09:00 UK time tomorrow, the last one that can be
 * emailed a day ahead.
 */
export function partnerClosingTodayWindowEnd(now: Date): Date {
  return sendMomentOn(addCalendarKeyDays(dayKey(now, LONDON_TIME_ZONE), 1));
}

/** The day the email names, seen from the London day it is sent on. */
export type PartnerClosingDay = "today" | "tomorrow";

export function partnerClosingDay(firstClose: Date, now: Date): PartnerClosingDay {
  return dayKey(firstClose, LONDON_TIME_ZONE) === dayKey(now, LONDON_TIME_ZONE)
    ? "today"
    : "tomorrow";
}

/** The first close as "19:00" on the UK clock. */
export function partnerClosingTodayUkTime(firstClose: Date): string {
  return instantToWallClock(firstClose, LONDON_TIME_ZONE).time;
}

/** One email per person per sale. */
export function partnerClosingTodayEmailKey(saleId: string, userId: string): string {
  return `partner_closing_today:${saleId}:${userId}`;
}

/** What the Lot closing soon setting adds about this email, or null while it is not sent. */
export function partnerClosingTodaySettingsNote(
  on: boolean = PARTNER_CLOSING_TODAY_EMAIL_ON,
): string | null {
  return on
    ? `for sales on ${SALE_PLATFORM_WORDS.atg.name}, once, on the morning lots start closing or the morning before`
    : null;
}
