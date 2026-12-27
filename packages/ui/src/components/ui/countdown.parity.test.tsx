import { act, render } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClockSource } from "../../clock/clock-source.js";
import { createClockStore } from "../../clock/clock-store.js";
import { replaceDefaultClockStore } from "../../clock/default-clock.js";
import { useClockNow } from "../../clock/index.js";
import { formatCountdown } from "../../lax/countdown-format.js";
import { Countdown as LaxCountdown } from "../../lax/countdown.js";
import { cn } from "../../lib/utils.js";
import { Countdown } from "./countdown.js";

/*
 * `OracleCountdown` is the component as it shipped before it delegated to the lax Countdown,
 * frozen here so the app's output is pinned: same text, rounding, ended wording, urgency, live
 * region and markup for the same times.
 */

function clampMs(ms: number) {
  return Math.max(0, ms);
}

/** Coarse bucket for screen-reader announcements (changes at most once per minute for sub-day ranges). */
function formatAnnounceBucket(secondsRemaining: number): string {
  if (secondsRemaining <= 0) return "Ended";
  const d = Math.floor(secondsRemaining / 86400);
  const h = Math.floor((secondsRemaining % 86400) / 3600);
  const m = Math.floor((secondsRemaining % 3600) / 60);
  if (d > 0) return `${d} day${d === 1 ? "" : "s"} ${h} hour${h === 1 ? "" : "s"}`;
  if (h > 0) return `${h} hour${h === 1 ? "" : "s"} ${m} minute${m === 1 ? "" : "s"}`;
  return `${m} minute${m === 1 ? "" : "s"}`;
}

type Urgency = "normal" | "soon" | "imminent";

type OracleProps = {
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
  onUrgencyChange?: (urgency: Urgency) => void;
  /** Style emphasis. `display` uses larger tabular figures with letter spacing. */
  variant?: "default" | "display";
};

/** Countdown with polite `aria-live` updates when the announce bucket changes.
 *
 * Urgency thresholds drive a `data-urgency` attribute consumers can style:
 *   - `normal`  : > soonThresholdSec
 *   - `soon`    : <= soonThresholdSec, > imminentThresholdSec
 *   - `imminent`: <= imminentThresholdSec
 */
function OracleCountdown({
  end,
  format,
  className,
  announce = true,
  soonThresholdSec = 300,
  imminentThresholdSec = 10,
  onUrgencyChange,
  variant = "default",
}: OracleProps) {
  /** `null` on the server and until mount, so the server render and first paint match. */
  const now = useClockNow(1000);
  const endMs = end.getTime();

  const secondsRemaining = now == null ? null : clampMs(Math.floor((endMs - now) / 1000));
  const display =
    secondsRemaining == null
      ? "…"
      : secondsRemaining <= 0
        ? "Ended"
        : format(secondsRemaining * 1000, end);
  const bucket = secondsRemaining == null ? "" : formatAnnounceBucket(secondsRemaining);

  const urgency: Urgency =
    secondsRemaining == null
      ? "normal"
      : secondsRemaining <= imminentThresholdSec
        ? "imminent"
        : secondsRemaining <= soonThresholdSec
          ? "soon"
          : "normal";

  const lastUrgencyRef = React.useRef<Urgency>(urgency);
  React.useEffect(() => {
    if (lastUrgencyRef.current !== urgency) {
      lastUrgencyRef.current = urgency;
      onUrgencyChange?.(urgency);
    }
  }, [urgency, onUrgencyChange]);

  const [liveMessage, setLiveMessage] = React.useState("");
  React.useEffect(() => {
    if (!announce) return;
    if (secondsRemaining == null) return;
    const msg = secondsRemaining <= 0 ? "Auction ended" : `Time remaining: ${bucket}`;
    setLiveMessage((prev) => (prev === msg ? prev : msg));
  }, [announce, bucket, secondsRemaining]);

  const variantClass =
    variant === "display"
      ? "tabular-nums tracking-[0.04em] text-[clamp(2rem,3vw+0.5rem,3.25rem)] leading-none"
      : "tabular-nums";

  const urgencyClass =
    urgency === "imminent"
      ? "text-live-red live-dot-pulse"
      : urgency === "soon"
        ? "text-live-red"
        : undefined;

  return (
    <span
      className={cn("inline-flex flex-col transition-colors", className)}
      data-urgency={urgency}
      style={{ transitionDuration: "var(--lax-motion-reveal)" }}
    >
      {announce ? (
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {liveMessage}
        </span>
      ) : null}
      <span className={cn(variantClass, urgencyClass)} aria-hidden={announce}>
        {display}
      </span>
    </span>
  );
}

const NOW = new Date("2026-06-01T12:00:00.000Z").getTime();
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  replaceDefaultClockStore(
    createClockStore({
      source: createClockSource({ wallNow: () => Date.now(), monotonicNow: () => Date.now() }),
    }),
  );
});
afterEach(() => {
  replaceDefaultClockStore(null);
  vi.useRealTimers();
});

// The app's own wording: seconds everywhere, so it shows part seconds are dropped first.
const appFormat = (ms: number) => `${Math.ceil(ms / SEC)}s left`;

/**
 * The one deliberate difference: the spoken time now comes from the shared
 * `formatCountdownSpoken`, which separates units with a comma and leaves out a zero unit
 * ("2 hours, 5 minutes"; "8 days" where it said "8 days 0 hours"; minutes too once days are
 * counted). Only the sr-only text.
 */
const commaless = (html: string) =>
  html
    .replace(/(\d+ (?:day|hour)s?), /g, "$1 ")
    .replace(/ 0 (?:hours?|minutes?)</g, "<")
    .replace(/(\d+ days? \d+ hours?) \d+ minutes?</g, "$1<");

const LEFT = [
  8 * DAY,
  2 * DAY + 5 * HOUR,
  2 * HOUR + 5 * MIN + 500,
  42 * MIN + 10 * SEC + 700,
  5 * MIN + 400,
  5 * MIN,
  31 * SEC + 1,
  10 * SEC + 500,
  1 * SEC + 1,
  900,
  1,
];

// Time left (ms) just either side of each wording change: the 7 day date cutoff, whole days and
// hours, the hour and minute rollovers, the seconds-only range, the last second, and the end.
const CHECKPOINTS_MS = [
  7 * DAY + 2 * SEC,
  7 * DAY - SEC,
  DAY + 2 * SEC,
  DAY - SEC,
  2 * HOUR + 5 * MIN + 500,
  HOUR + 2 * SEC,
  HOUR - SEC,
  MIN + 2 * SEC,
  MIN - SEC,
  10 * SEC + 500,
  2 * SEC,
  SEC - 1,
  -SEC,
];

describe("components/ui Countdown parity", () => {
  it.each(LEFT)(
    "renders the same markup as before, %i ms before the end, as time passes",
    (left) => {
      const end = new Date(NOW + left);
      const a = render(<OracleCountdown end={end} format={appFormat} />);
      const b = render(<Countdown end={end} format={appFormat} />);
      const same = () =>
        expect(commaless(b.container.innerHTML)).toBe(commaless(a.container.innerHTML));
      for (const step of [0, 400, 600, 1000, 1000, 5 * SEC, 30 * SEC, 6 * MIN]) {
        act(() => {
          vi.advanceTimersByTime(step);
        });
        same();
      }
      if (left <= HOUR) {
        act(() => {
          vi.advanceTimersByTime(left);
        });
        same();
      } else {
        // Ticking through days second by second re-renders both trees hundreds of thousands of
        // times (slow enough to time out on a loaded runner). Jump the clock to just either side
        // of each wording boundary instead, then let one tick pick the new time up.
        for (const remaining of CHECKPOINTS_MS) {
          if (remaining >= end.getTime() - Date.now()) continue;
          vi.setSystemTime(end.getTime() - remaining);
          act(() => {
            vi.advanceTimersByTime(SEC);
          });
          same();
        }
      }
    },
  );

  it("says Ended and announces 'Auction ended' once over, as before", () => {
    const end = new Date(NOW + 2 * SEC);
    const { container } = render(<Countdown end={end} format={appFormat} />);
    act(() => {
      vi.advanceTimersByTime(3 * SEC);
    });
    expect(container).toHaveTextContent("Ended");
    expect(container.querySelector("[aria-live=polite]")).toHaveTextContent("Auction ended");
  });

  it("rounds down to whole seconds before formatting (old) where lax rounds up", () => {
    const end = new Date(NOW + 5 * SEC + 400);
    const old = render(<Countdown end={end} format={(ms) => String(ms)} announce={false} />);
    const lax = render(
      <LaxCountdown end={end} format={(ms) => String(ms)} announce={false} tickMs={1000} />,
    );
    expect(old.container).toHaveTextContent("5000");
    expect(lax.container).toHaveTextContent("5400");
  });

  it("is the lax Countdown with the legacy options: same text as the lax export for the same time", () => {
    for (const left of [3 * DAY, 2 * HOUR + 5 * MIN, 42 * MIN + 10 * SEC, 45 * SEC]) {
      const end = new Date(NOW + left);
      // A whole-second time, so rounding agrees; the lax default wording on both.
      const old = render(
        <Countdown
          end={end}
          format={(ms, e) => (ms > 7 * DAY ? "date" : formatCountdown(ms, e, new Date(NOW)))}
          announce={false}
        />,
      );
      const lax = render(<LaxCountdown end={end} announce={false} />);
      expect(old.container.textContent).toBe(lax.container.textContent);
    }
  });

  it("calls onUrgencyChange with the same calls, in the same order, as before", () => {
    const oldCalls = vi.fn();
    const newCalls = vi.fn();
    const end = new Date(NOW + 12 * SEC);
    render(
      <OracleCountdown
        end={end}
        format={appFormat}
        soonThresholdSec={30}
        onUrgencyChange={oldCalls}
      />,
    );
    render(
      <Countdown end={end} format={appFormat} soonThresholdSec={30} onUrgencyChange={newCalls} />,
    );
    act(() => {
      vi.advanceTimersByTime(15 * SEC);
    });
    expect(oldCalls.mock.calls.length).toBeGreaterThan(0);
    expect(newCalls.mock.calls).toEqual(oldCalls.mock.calls);
    expect(newCalls).toHaveBeenLastCalledWith("imminent");
  });

  it("matches the old markup with announce={false}", () => {
    const end = new Date(NOW + 42 * MIN + 10 * SEC + 700);
    const a = render(<OracleCountdown end={end} format={appFormat} announce={false} />);
    const b = render(<Countdown end={end} format={appFormat} announce={false} />);
    for (const step of [0, 400, 1000, 30 * SEC]) {
      act(() => {
        vi.advanceTimersByTime(step);
      });
      expect(b.container.innerHTML).toBe(a.container.innerHTML);
    }
    expect(b.container.querySelector("[aria-live]")).toBeNull();
  });

  it("matches the old markup with variant=display", () => {
    const end = new Date(NOW + 20 * SEC + 300);
    const a = render(<OracleCountdown end={end} format={appFormat} variant="display" />);
    const b = render(<Countdown end={end} format={appFormat} variant="display" />);
    for (const step of [0, 1000, 5 * SEC, 10 * SEC]) {
      act(() => {
        vi.advanceTimersByTime(step);
      });
      expect(commaless(b.container.innerHTML)).toBe(commaless(a.container.innerHTML));
    }
  });

  it("matches the old markup with a custom className", () => {
    const end = new Date(NOW + 3 * HOUR + 500);
    const a = render(<OracleCountdown end={end} format={appFormat} className="my-class mt-2" />);
    const b = render(<Countdown end={end} format={appFormat} className="my-class mt-2" />);
    for (const step of [0, 1000, 60 * SEC]) {
      act(() => {
        vi.advanceTimersByTime(step);
      });
      expect(commaless(b.container.innerHTML)).toBe(commaless(a.container.innerHTML));
    }
  });

  it("matches the old markup when `end` is moved later mid-countdown", () => {
    const first = new Date(NOW + 40 * SEC + 500);
    const later = new Date(NOW + 5 * MIN + 500);
    const oldCalls = vi.fn();
    const newCalls = vi.fn();
    const a = render(<OracleCountdown end={first} format={appFormat} onUrgencyChange={oldCalls} />);
    const b = render(<Countdown end={first} format={appFormat} onUrgencyChange={newCalls} />);
    act(() => {
      vi.advanceTimersByTime(10 * SEC + 400);
    });
    expect(commaless(b.container.innerHTML)).toBe(commaless(a.container.innerHTML));
    // The sale is extended between ticks: the visible text must still agree at once.
    a.rerender(<OracleCountdown end={later} format={appFormat} onUrgencyChange={oldCalls} />);
    b.rerender(<Countdown end={later} format={appFormat} onUrgencyChange={newCalls} />);
    expect(commaless(b.container.innerHTML)).toBe(commaless(a.container.innerHTML));
    for (const step of [600, 1000, 30 * SEC, 4 * MIN]) {
      act(() => {
        vi.advanceTimersByTime(step);
      });
      expect(commaless(b.container.innerHTML)).toBe(commaless(a.container.innerHTML));
    }
    expect(newCalls.mock.calls).toEqual(oldCalls.mock.calls);
  });
});
