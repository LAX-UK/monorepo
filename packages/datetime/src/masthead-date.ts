/**
 * The dashboard masthead's date line: "Wednesday 9 December".
 *
 * This is a deliberate, masthead-only exception to the one date style (date-style.ts). It names
 * the business day above a dashboard title and carries no time of day, so it never ticks. Do not
 * use it for any other date: every other line a person reads uses `formatWhen` and its siblings.
 *
 * It lives on the `@auction/datetime/masthead` subpath, not the root barrel, and `scripts/datetime-rule.mjs`
 * bans it outside the dashboard eyebrow.
 */
import { LOCALE, LONDON_TIME_ZONE } from "./constants.js";

const mastheadFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: LONDON_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});

/**
 * The London calendar day at `instant`, whatever zone the viewer is in: London is the day deadlines
 * already follow, and needs no viewer-zone cookie. Masthead only (see the file note).
 */
export function formatMastheadDate(instant: Date): string {
  // Join the parts so the shape does not depend on a runtime's punctuation (some insert a comma
  // after the weekday).
  const parts = mastheadFormat.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}
