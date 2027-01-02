/**
 * Rules for the "Closing starts today" email to people watching lots in a sale run on the partner
 * platform. LAX knows neither the live closing times nor anyone's bids there, so the one email
 * goes on the morning of the day the sale's first lot closes.
 */
import {
  LONDON_TIME_ZONE,
  dayKey,
  instantToWallClock,
  wallClockToInstant,
} from "@auction/datetime";
import { SALE_PLATFORM_WORDS } from "./sale-platform-words.js";

/**
 * The email's switch, off until it is approved to send. Turning it on starts the email and adds
 * its line to the Ending soon setting; nothing else has to change.
 */
export const PARTNER_CLOSING_TODAY_EMAIL_ON: boolean = false;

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

/** The first close as "19:00" on the UK clock. */
export function partnerClosingTodayUkTime(firstClose: Date): string {
  return instantToWallClock(firstClose, LONDON_TIME_ZONE).time;
}

/** One email per person per sale. */
export function partnerClosingTodayEmailKey(saleId: string, userId: string): string {
  return `partner_closing_today:${saleId}:${userId}`;
}

/** What the Ending soon setting says about this email, or null while it is not sent. */
export function partnerClosingTodaySettingsNote(
  on: boolean = PARTNER_CLOSING_TODAY_EMAIL_ON,
): string | null {
  return on
    ? `For sales on ${SALE_PLATFORM_WORDS.atg.name}, we email once on the morning lots start closing.`
    : null;
}
