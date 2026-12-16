"use client";

import { LONDON_TIME_ZONE } from "@auction/datetime";
import { useClockTick } from "../clock/index.js";
import { cn } from "../lib/utils.js";
import {
  COUNTDOWN_DATE_BEYOND_MS,
  countdownNextChangeMs,
  formatCountdown,
  wholeSeconds,
} from "./countdown-format.js";

/** The time left in words for a screen reader, to the minute so it does not chatter. */
function spokenBucket(msLeft: number): string {
  const total = wholeSeconds(msLeft);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  if (days > 0) return `${unit(days, "day")} ${unit(hours, "hour")}`;
  if (hours > 0) return `${unit(hours, "hour")} ${unit(minutes, "minute")}`;
  return minutes > 0 ? unit(minutes, "minute") : "less than a minute";
}

export type CountdownUrgency = "normal" | "soon" | "imminent";

export type CountdownProps = {
  end: Date;
  /**
   * Milliseconds to add to this device's clock to get server time (server minus device). For a
   * page that read the server's time once and has no clock sync of its own; 0 when the tab's
   * clock is already aligned.
   */
  serverOffsetMs?: number;
  /** Your own wording for the time left; the date beyond a week is then yours too. */
  format?: (msLeft: number, end: Date) => string;
  /** The zone the date beyond a week is told in. */
  zone?: string;
  /** What shows at the end. */
  endedLabel?: string;
  /** What the server render and the first paint show, before the clock is read. */
  placeholder?: string;
  /** Polite live-region updates, once a minute at most. False when something else announces it. */
  announce?: boolean;
  /** The words a screen reader hears before the time left. */
  announcePrefix?: string;
  /** Seconds left at or under which `data-urgency` is `soon`. */
  soonThresholdSec?: number;
  /** Seconds left at or under which `data-urgency` is `imminent`. */
  imminentThresholdSec?: number;
  /** `display` sets the figures large, for a hero. */
  variant?: "default" | "display";
  className?: string;
};

/**
 * A live countdown to `end`, on the tab's server-aligned clock. It wakes only when its text
 * changes: once a second in the final hour, once a minute before that, and not at all until a
 * week is left (a date shows until then). The digits never animate. `data-urgency` is `soon`,
 * then `imminent`, for styling; `soon` turns the text red.
 */
export function Countdown({
  end,
  serverOffsetMs = 0,
  format,
  zone = LONDON_TIME_ZONE,
  endedLabel = "Ended",
  placeholder = "…",
  announce = true,
  announcePrefix = "Time remaining:",
  soonThresholdSec = 300,
  imminentThresholdSec = 10,
  variant = "default",
  className,
}: CountdownProps) {
  const endMs = end.getTime();
  const msLeftAt = (clockMs: number) => endMs - (clockMs + serverOffsetMs);
  const clock = useClockTick((now) => countdownNextChangeMs(msLeftAt(now)), {
    key: `${endMs}:${serverOffsetMs}`,
  });

  const nowMs = clock == null ? null : clock + serverOffsetMs;
  const msLeft = nowMs == null ? null : endMs - nowMs;
  const ended = msLeft != null && msLeft <= 0;
  const seconds = msLeft == null ? null : wholeSeconds(msLeft);
  const urgency: CountdownUrgency =
    seconds == null || seconds <= 0 || seconds > soonThresholdSec
      ? "normal"
      : seconds <= imminentThresholdSec
        ? "imminent"
        : "soon";
  const text =
    msLeft == null
      ? placeholder
      : ended
        ? endedLabel
        : format
          ? format(msLeft, end)
          : formatCountdown(msLeft, end, new Date(nowMs ?? 0), zone);
  const spoken =
    msLeft == null || msLeft > COUNTDOWN_DATE_BEYOND_MS
      ? ""
      : ended
        ? endedLabel
        : `${announcePrefix} ${spokenBucket(msLeft)}`;

  return (
    <span
      data-urgency={urgency}
      className={cn(
        "inline-flex flex-col tabular-nums",
        variant === "display" && "font-lax text-lax-28 leading-none font-semibold tracking-tight",
        urgency !== "normal" && "text-lax-danger",
        className,
      )}
    >
      {announce ? (
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {spoken}
        </span>
      ) : null}
      <span aria-hidden={announce && spoken !== "" ? true : undefined}>{text}</span>
    </span>
  );
}
