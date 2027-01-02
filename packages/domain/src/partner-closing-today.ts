/**
 * Rules for the "Closing starts today" email to people watching lots in a sale run on the partner
 * platform. LAX knows neither the live closing times nor anyone's bids there, so the one email
 * goes on the morning of the day the sale's first lot closes.
 */
import {
  LONDON_TIME_ZONE,
  dayKey,
  instantToWallClock,
  londonDayEndExclusive,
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

/** When it goes, on the clock of the London day the first lot closes. */
export const PARTNER_CLOSING_TODAY_SEND_TIME = "09:00";

/**
 * From 09:00 UK time on the day the first lot closes, until lots start closing: never a day
 * early, and never once closing has begun.
 */
export function isPartnerClosingTodayDue(firstClose: Date, now: Date): boolean {
  if (now.getTime() >= firstClose.getTime()) return false;
  const opens = wallClockToInstant(
    dayKey(firstClose, LONDON_TIME_ZONE),
    PARTNER_CLOSING_TODAY_SEND_TIME,
    LONDON_TIME_ZONE,
  );
  return opens.ok && now.getTime() >= opens.instant.getTime();
}

/**
 * The latest first close worth reading at `now`: the end of the London day. The email only goes on
 * the day of the first close, so a later close is never due.
 */
export function partnerClosingTodayWindowEnd(now: Date): Date {
  return new Date(londonDayEndExclusive(dayKey(now, LONDON_TIME_ZONE)).getTime() - 1);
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
    ? `for sales on ${SALE_PLATFORM_WORDS.atg.name}, once on the morning lots start closing`
    : null;
}
