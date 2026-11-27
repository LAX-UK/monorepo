import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";

/** "Thu 12 Nov, 04:49 GMT": the one moment style, in London time. */
export function formatAtgMoment(date: Date, now: Date): string {
  return formatWhen(date, LONDON_TIME_ZONE, now);
}
