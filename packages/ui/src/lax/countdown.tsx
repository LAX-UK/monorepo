"use client";

import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";
import { useClockTick } from "../clock/index.js";
import { cn } from "../lib/utils.js";

/** Beyond this a moment is told as a date, not counted down. */
export const COUNTDOWN_DATE_BEYOND_MS = 7 * 24 * 60 * 60 * 1000;
/** Within this the clock shows seconds. */
export const COUNTDOWN_SECONDS_WITHIN_MS = 60 * 60 * 1000;

/** Whole seconds left, rounded up, so the clock reads "1s" until the true end. */
function wholeSeconds(msLeft: number): number {
  return msLeft > 0 ? Math.ceil(msLeft / 1000) : 0;
}

/**
 * The time rule in one place: beyond a week the date ("Fri 27 Nov, 20:19 GMT", from
 * `formatWhen`), then "2d 5h", "5h 12m", and minutes with seconds only in the final hour
 * ("42m 10s"). Apps with their own wording pass `format` to `Countdown` instead.
 */
export function formatCountdown(
  msLeft: number,
  end: Date,
  now: Date,
  zone: string = LONDON_TIME_ZONE,
): string {
  if (msLeft > COUNTDOWN_DATE_BEYOND_MS) return formatWhen(end, zone, now);
  const total = wholeSeconds(msLeft);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Milliseconds until the text next changes, or `null` once the end has passed. */
export function countdownNextChangeMs(msLeft: number): number | null {
  if (msLeft <= 0) return null;
  // The date turns into a countdown when a week is left.
  if (msLeft > COUNTDOWN_DATE_BEYOND_MS) return msLeft - COUNTDOWN_DATE_BEYOND_MS + 1;
  // Seconds run in the final hour; the second changes as the rounded-up count drops.
  if (msLeft <= COUNTDOWN_SECONDS_WITHIN_MS) return (msLeft % 1000 || 1000) + 1;
  // Otherwise the text changes when the minute count does, one second before a whole minute.
  const minute = Math.floor(wholeSeconds(msLeft) / 60);
  return msLeft - (minute * 60 - 1) * 1000 + 1;
}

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
