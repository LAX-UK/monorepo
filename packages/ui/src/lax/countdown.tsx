"use client";

import { LONDON_TIME_ZONE, formatCountdownSpoken, wholeSecondsLeft } from "@auction/datetime";
import * as React from "react";
import { useClockTick } from "../clock/index.js";
import { cn } from "../lib/utils.js";
import {
  COUNTDOWN_DATE_BEYOND_MS,
  countdownNextChangeMs,
  formatCountdown,
} from "./countdown-format.js";

export type CountdownUrgency = "normal" | "soon" | "imminent";

export type CountdownProps = {
  end: Date;
  /** Your own wording for the time left; the date beyond a week is then yours too. */
  format?: (msLeft: number, end: Date) => string;
  /** The zone the date beyond a week is told in. */
  zone?: string;
  /** What shows at the end. */
  endedLabel?: string;
  /** What a screen reader hears at the end; `endedLabel` by default. */
  endedAnnouncement?: string;
  /** What the server render and the first paint show, before the clock is read. */
  placeholder?: string;
  /** Polite live-region updates, once a minute at most. False when something else announces it. */
  announce?: boolean;
  /** Announce while the date shows (beyond a week) as well. Off by default: a date is not a clock. */
  announceBeyondWeek?: boolean;
  /** The words a screen reader hears before the time left. */
  announcePrefix?: string;
  /** Seconds left at or under which `data-urgency` is `soon`. */
  soonThresholdSec?: number;
  /** Seconds left at or under which `data-urgency` is `imminent`. */
  imminentThresholdSec?: number;
  /**
   * How a part second counts. `up` (default) reads "1s" until the true end; `down` drops the part
   * second before anything is formatted, and the countdown is over once under a second is left
   * (what the older `components/ui/countdown` has always done).
   */
  round?: "up" | "down";
  /**
   * Redraw on this fixed grid in ms (1000 = every second, on the second) instead of only when the
   * default wording changes. For a `format` that shows seconds earlier than the default does.
   */
  tickMs?: number;
  /** Called when `data-urgency` changes. */
  onUrgencyChange?: (urgency: CountdownUrgency) => void;
  /**
   * `legacy` keeps the older kit's classes and colours (`text-live-red`, the pulse), for
   * `components/ui/countdown` only; new work uses the default.
   */
  appearance?: "lax" | "legacy";
  /** `display` sets the figures large, for a hero. */
  variant?: "default" | "display";
  className?: string;
};

/**
 * A live countdown to `end`, on the tab's server-aligned clock (`useClockTick` already returns
 * server time, so there is no offset to pass: sync the shared clock instead, see
 * `replaceDefaultClockStore` and `createClockSource`). It wakes only when its text
 * changes: once a second in the final hour, once a minute before that, and not at all until a
 * week is left (a date shows until then). The digits never animate. `data-urgency` is `soon`,
 * then `imminent`, for styling; `soon` turns the text red.
 */
export function Countdown({
  end,
  format,
  zone = LONDON_TIME_ZONE,
  endedLabel = "Ended",
  endedAnnouncement,
  placeholder = "…",
  announce = true,
  announceBeyondWeek = false,
  announcePrefix = "Time remaining:",
  soonThresholdSec = 300,
  imminentThresholdSec = 10,
  round = "up",
  tickMs,
  onUrgencyChange,
  appearance = "lax",
  variant = "default",
  className,
}: CountdownProps) {
  const endMs = end.getTime();
  const legacy = appearance === "legacy";
  const down = round === "down";
  const clock = useClockTick(
    (now) => (tickMs ? tickMs - (now % tickMs) : countdownNextChangeMs(endMs - now)),
    { key: tickMs ? `tick:${tickMs}` : `${endMs}:auto` },
  );

  const rawLeft = clock == null ? null : endMs - clock;
  const seconds =
    rawLeft == null
      ? null
      : down
        ? Math.max(0, Math.floor(rawLeft / 1000))
        : wholeSecondsLeft(rawLeft);
  const msLeft = rawLeft == null || seconds == null ? null : down ? seconds * 1000 : rawLeft;
  const ended = seconds != null && seconds <= 0;
  // The older component stays "imminent" once ended (its colour holds); the lax one goes calm.
  const urgency: CountdownUrgency =
    seconds == null || (seconds <= 0 && !legacy) || seconds > soonThresholdSec
      ? "normal"
      : seconds <= imminentThresholdSec
        ? "imminent"
        : "soon";

  const lastUrgency = React.useRef(urgency);
  React.useEffect(() => {
    if (lastUrgency.current !== urgency) {
      lastUrgency.current = urgency;
      onUrgencyChange?.(urgency);
    }
  }, [urgency, onUrgencyChange]);

  const text =
    msLeft == null
      ? placeholder
      : ended
        ? endedLabel
        : format
          ? format(msLeft, end)
          : formatCountdown(msLeft, end, new Date(clock ?? 0), zone);
  const spoken =
    msLeft == null || (!announceBeyondWeek && msLeft > COUNTDOWN_DATE_BEYOND_MS)
      ? ""
      : ended
        ? (endedAnnouncement ?? endedLabel)
        : `${announcePrefix} ${formatCountdownSpoken(msLeft)}`;

  const rootClass = legacy
    ? "inline-flex flex-col transition-colors"
    : cn(
        "inline-flex flex-col tabular-nums",
        variant === "display" && "font-lax text-lax-28 leading-none font-semibold tracking-tight",
        urgency !== "normal" && "text-lax-danger",
      );
  const textClass = legacy
    ? cn(
        variant === "display"
          ? "tabular-nums tracking-[0.04em] text-[clamp(2rem,3vw+0.5rem,3.25rem)] leading-none"
          : "tabular-nums",
        urgency === "imminent"
          ? "text-live-red live-dot-pulse"
          : urgency === "soon"
            ? "text-live-red"
            : undefined,
      )
    : undefined;

  return (
    <span
      className={cn(rootClass, className)}
      data-urgency={urgency}
      style={legacy ? { transitionDuration: "var(--motion-duration-lg, 520ms)" } : undefined}
    >
      {announce ? (
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {spoken}
        </span>
      ) : null}
      <span
        className={textClass}
        aria-hidden={legacy ? announce : announce && spoken !== "" ? true : undefined}
      >
        {text}
      </span>
    </span>
  );
}
