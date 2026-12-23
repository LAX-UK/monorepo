"use client";

import { Countdown as LaxCountdown } from "../../lax/countdown.js";
import type { CountdownUrgency } from "../../lax/countdown.js";

export type { CountdownUrgency };

export type CountdownProps = {
  end: Date;
  /** The one time wording, from milliseconds left: the app passes its countdown formatter. */
  format: (msRemaining: number, end: Date) => string;
  className?: string;
  /** When false, no live region (visual only). */
  announce?: boolean;
  /** Threshold in seconds for `soon` urgency (color shift). Default 300 (5 min). */
  soonThresholdSec?: number;
  /** Threshold in seconds for `imminent` urgency (pulse). Default 10. */
  imminentThresholdSec?: number;
  /** Optional callback when urgency level changes (e.g., to trigger ambient effects). */
  onUrgencyChange?: (urgency: CountdownUrgency) => void;
  /** Style emphasis. `display` uses larger tabular figures with letter spacing. */
  variant?: "default" | "display";
};

/**
 * The app countdown, kept for existing callers. It is the lax `Countdown` (one implementation of
 * the clock, rounding, urgency and spoken wording) with this component's long-standing behaviour
 * pinned: part seconds are dropped before formatting, it redraws every second, the end reads
 * "Ended" and is announced as "Auction ended", and the older kit's colours stay.
 *
 * Urgency thresholds drive a `data-urgency` attribute consumers can style:
 *   - `normal`  : > soonThresholdSec
 *   - `soon`    : <= soonThresholdSec, > imminentThresholdSec
 *   - `imminent`: <= imminentThresholdSec
 */
export function Countdown(props: CountdownProps) {
  return (
    <LaxCountdown
      {...props}
      appearance="legacy"
      round="down"
      tickMs={1000}
      endedLabel="Ended"
      endedAnnouncement="Auction ended"
      announceBeyondWeek
    />
  );
}
