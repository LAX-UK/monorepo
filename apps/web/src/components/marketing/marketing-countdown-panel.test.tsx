import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarketingCountdownPanel } from "./marketing-countdown-panel";

const NOW = new Date("2026-11-01T12:00:00Z");
const DAY = 86_400_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const closeSpec = (offsetMs: number) => ({
  firstCloseAt: new Date(NOW.getTime() + offsetMs).toISOString(),
  zone: "Europe/London",
  deliveryMode: "online" as const,
  inRoomNow: false,
  external: false,
});

function renderClosing(offsetMs: number) {
  return render(
    <MarketingCountdownPanel
      label="Closes in"
      showLiveDot
      status="active"
      closeSpec={closeSpec(offsetMs)}
      endIso={new Date(NOW.getTime() + offsetMs).toISOString()}
    />,
  );
}

function opening(offsetMs: number) {
  return (
    <MarketingCountdownPanel
      label="Opens in"
      closeSpec={closeSpec(offsetMs)}
      endIso={new Date(NOW.getTime() + offsetMs).toISOString()}
    />
  );
}

describe("MarketingCountdownPanel beyond a week", () => {
  it("tells the date, not tiles, a moment past seven days", () => {
    renderClosing(7 * DAY + 1000);
    expect(screen.getByText("Lots close from Sun 8 Nov, 12:00 GMT")).toBeTruthy();
    expect(screen.queryByText("Days")).toBeNull();
  });

  it("shows tiles from exactly seven days down", () => {
    renderClosing(7 * DAY);
    expect(screen.getByText("Days")).toBeTruthy();
    expect(screen.queryByText("Sec")).toBeNull();
    expect(screen.queryByText(/GMT/)).toBeNull();
  });
});

describe("MarketingCountdownPanel seconds", () => {
  it("shows no seconds tile two days out", () => {
    renderClosing(2 * DAY + 5 * 3_600_000);
    expect(screen.getByText("Hours")).toBeTruthy();
    expect(screen.queryByText("Sec")).toBeNull();
    expect(screen.queryByText("Min")).toBeNull();
  });

  it("shows seconds in the final hour", () => {
    renderClosing(42 * 60_000);
    expect(screen.getByText("Min")).toBeTruthy();
    expect(screen.getByText("Sec")).toBeTruthy();
  });
});

describe("MarketingCountdownPanel opening", () => {
  it("draws only the date on the server, never 'Opens in <date>'", () => {
    const html = renderToString(opening(2 * DAY));
    expect(html).toContain("Opens");
    expect(html).not.toContain("Opens in");
    expect(html).toContain("GMT");
  });

  it("counts days and hours once the clock is known", () => {
    render(opening(2 * DAY + 3 * 3_600_000));
    expect(screen.getByText("Opens in")).toBeTruthy();
    expect(screen.getByText("2 days 3 hours")).toBeTruthy();
  });
});

describe("MarketingCountdownPanel past the first close", () => {
  it("tells an active sale's lots are closing, and never that it has ended", () => {
    renderClosing(-60_000);
    expect(screen.getByText("Lots closing now")).toBeTruthy();
    expect(screen.queryByText(/has ended|Sale ended/i)).toBeNull();
  });
});
