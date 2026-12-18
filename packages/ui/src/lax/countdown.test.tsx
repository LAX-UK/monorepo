import { formatCountdownShort, formatCountdownSpoken } from "@auction/datetime";
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClockSource } from "../clock/clock-source.js";
import { createClockStore } from "../clock/clock-store.js";
import { replaceDefaultClockStore } from "../clock/default-clock.js";
import {
  COUNTDOWN_DATE_BEYOND_MS,
  Countdown,
  countdownNextChangeMs,
  formatCountdown,
} from "./index.js";

const NOW = new Date("2026-06-01T12:00:00.000Z").getTime();
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const D2 = 2 * DAY;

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

const at = (ms: number) => new Date(NOW + ms);

describe("formatCountdown", () => {
  it("counts days and hours, hours and minutes, with seconds only in the final hour", () => {
    const end = at(0);
    expect(formatCountdown(2 * DAY + 5 * HOUR, end, end)).toBe("2d 5h");
    expect(formatCountdown(5 * HOUR + 12 * MIN, end, end)).toBe("5h 12m");
    expect(formatCountdown(HOUR, end, end)).toBe("1h 0m");
    expect(formatCountdown(HOUR - SEC, end, end)).toBe("59m 59s");
    expect(formatCountdown(42 * MIN + 10 * SEC, end, end)).toBe("42m 10s");
    expect(formatCountdown(45 * SEC, end, end)).toBe("45s");
  });

  it("is the shared wording: the same as @auction/datetime's short form", () => {
    for (const ms of [
      2 * DAY + 5 * HOUR,
      5 * HOUR + 12 * MIN,
      42 * MIN + 10 * SEC,
      45 * SEC,
      200,
    ]) {
      expect(formatCountdown(ms, at(ms), at(0))).toBe(formatCountdownShort(ms));
    }
  });

  it("rounds a part second up, so it reads 1s until the true end", () => {
    expect(formatCountdown(200, at(200), at(0))).toBe("1s");
  });

  it("tells the date beyond seven days, from the datetime helper", () => {
    const end = new Date("2026-06-20T20:19:00.000Z");
    const now = new Date("2026-06-01T12:00:00.000Z");
    expect(formatCountdown(end.getTime() - now.getTime(), end, now)).toBe("Sat 20 Jun, 21:19 BST");
  });

  it("counts down at exactly seven days and tells the date just past it", () => {
    const now = at(0);
    expect(
      formatCountdown(
        COUNTDOWN_DATE_BEYOND_MS,
        new Date(now.getTime() + COUNTDOWN_DATE_BEYOND_MS),
        now,
      ),
    ).toBe("7d 0h");
    expect(
      formatCountdown(
        COUNTDOWN_DATE_BEYOND_MS + 1,
        new Date(now.getTime() + COUNTDOWN_DATE_BEYOND_MS + 1),
        now,
      ),
    ).toMatch(/^\w{3} \d+ \w{3}, /);
  });
});

describe("countdownNextChangeMs", () => {
  it("is null once ended", () => {
    expect(countdownNextChangeMs(0)).toBeNull();
    expect(countdownNextChangeMs(-5)).toBeNull();
  });
  it("wakes when the date turns into a countdown", () => {
    expect(countdownNextChangeMs(8 * DAY)).toBe(DAY + 1);
  });
  it("wakes every second in the final hour and once a minute before it", () => {
    expect(countdownNextChangeMs(30 * MIN + 400)).toBe(401);
    expect(countdownNextChangeMs(30 * MIN)).toBe(SEC + 1);
    // 2h 05m 30s left shows "2h 5m"; it shows "2h 4m" once 2h 04m 59s is left.
    expect(countdownNextChangeMs(2 * HOUR + 5 * MIN + 30 * SEC)).toBe(31 * SEC + 1);
  });
});

describe("Countdown", () => {
  it("shows the placeholder on the server", () => {
    const html = renderToString(<Countdown end={at(5 * MIN)} />);
    expect(html).toContain("…");
  });

  it("counts down in the final hour, a second at a time", () => {
    render(<Countdown end={at(42 * MIN + 10 * SEC)} announce={false} />);
    expect(screen.getByText("42m 10s")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3 * SEC + 10);
    });
    expect(screen.getByText("42m 7s")).toBeInTheDocument();
  });

  it("counts on the shared clock, which is already aligned to the server", () => {
    // The device clock is 10 minutes behind the server: the shared store says it is 5 minutes
    // before the end, and the countdown shows that with no offset of its own to apply.
    replaceDefaultClockStore(
      createClockStore({
        source: createClockSource({
          wallNow: () => Date.now() + 10 * MIN,
          monotonicNow: () => Date.now(),
        }),
      }),
    );
    render(<Countdown end={at(15 * MIN)} announce={false} />);
    expect(screen.getByText("5m 0s")).toBeInTheDocument();
  });

  it("has no serverOffsetMs: the shared clock sync is the only correction", () => {
    // @ts-expect-error serverOffsetMs was removed; double-correcting the aligned clock was a bug.
    render(<Countdown end={at(5 * MIN)} serverOffsetMs={-5 * MIN} announce={false} />);
    expect(screen.getByText("5m 0s")).toBeInTheDocument();
  });

  it("shows the date beyond seven days and does not tick until it is a countdown", () => {
    render(<Countdown end={at(10 * DAY)} announce={false} />);
    expect(screen.getByText(/^\w{3} \d+ \w{3}, /)).toBeInTheDocument();
    // Day by day, as the clock wakes the countdown: still a date until a week is left.
    for (let day = 0; day < 3; day++) {
      act(() => {
        vi.advanceTimersByTime(DAY);
      });
    }
    expect(screen.getByText(/^\w{3} \d+ \w{3}, /)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(HOUR);
    });
    expect(screen.getByText("6d 23h")).toBeInTheDocument();
  });

  it("shows the ended label at the end and stays there", () => {
    render(<Countdown end={at(2 * SEC)} announce={false} endedLabel="Closed" />);
    act(() => {
      vi.advanceTimersByTime(3 * SEC + 10);
    });
    expect(screen.getByText("Closed")).toBeInTheDocument();
  });

  it("uses the caller's wording and passes it the end", () => {
    const format = vi.fn((ms: number) => `${Math.round(ms / SEC)} secs`);
    const end = at(90 * SEC);
    render(<Countdown end={end} format={format} announce={false} />);
    expect(screen.getByText("90 secs")).toBeInTheDocument();
    expect(format).toHaveBeenCalledWith(expect.any(Number), end);
  });

  it("sets data-urgency as the end nears", () => {
    const { container } = render(
      <Countdown end={at(20 * SEC)} soonThresholdSec={30} announce={false} />,
    );
    const root = container.firstElementChild;
    expect(root).toHaveAttribute("data-urgency", "soon");
    act(() => {
      vi.advanceTimersByTime(11 * SEC + 10);
    });
    expect(root).toHaveAttribute("data-urgency", "imminent");
  });

  it("announces politely by the minute and hides the ticking digits", () => {
    const { container } = render(<Countdown end={at(2 * HOUR + 5 * MIN)} />);
    const live = container.querySelector("[aria-live=polite]");
    expect(live).toHaveTextContent("Time remaining: 2 hours, 5 minutes");
    expect(screen.getByText("2h 5m")).toHaveAttribute("aria-hidden", "true");
  });

  it("speaks with the shared spoken wording", () => {
    const { container } = render(<Countdown end={at(D2 + 3 * HOUR)} announceBeyondWeek />);
    expect(container.querySelector("[aria-live=polite]")).toHaveTextContent(
      `Time remaining: ${formatCountdownSpoken(D2 + 3 * HOUR)}`,
    );
  });

  it("announces the ended announcement, or the ended label", () => {
    const { container, rerender } = render(
      <Countdown end={at(0)} endedLabel="Closed" endedAnnouncement="Sale closed" />,
    );
    expect(container.querySelector("[aria-live=polite]")).toHaveTextContent("Sale closed");
    rerender(<Countdown end={at(0)} endedLabel="Closed" />);
    expect(container.querySelector("[aria-live=polite]")).toHaveTextContent("Closed");
  });

  it("announces nothing for a date", () => {
    const { container } = render(<Countdown end={at(10 * DAY)} />);
    expect(container.querySelector("[aria-live=polite]")).toBeEmptyDOMElement();
  });
});
