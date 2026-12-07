import { formatCountdownClock, formatTimeLeft } from "@auction/domain";

/** The final hour counting in minutes and seconds as a clock: "42:09". */
export function formatCoverClock(msLeft: number): string {
  return formatCountdownClock(msLeft);
}

/** The final hour counting in words: "42 minutes 8 seconds". */
export function formatCoverTimeLeft(msLeft: number): string {
  return formatTimeLeft(msLeft, { showSeconds: true });
}

/** Fills the template for the time left: `{time}` takes the clock, `{words}` the same in words. */
export function coverTickText(template: string, msLeft: number): string {
  return template
    .replace("{time}", formatCoverClock(msLeft))
    .replace("{words}", formatCoverTimeLeft(msLeft));
}
