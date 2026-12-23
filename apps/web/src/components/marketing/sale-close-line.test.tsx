import { type SaleCloseSpec, saleCloseView } from "@/lib/time/sale-close";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaleCloseLine } from "./sale-close-line";

const clock = vi.hoisted(() => ({ nowMs: null as number | null }));
vi.mock("@auction/ui/clock", () => ({ useClockTick: () => clock.nowMs }));

const NOW = new Date("2026-12-07T12:00:00Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const sale = (endsInMs: number, extra: Partial<Parameters<typeof saleCloseView>[0]> = {}) =>
  saleCloseView(
    {
      endTime: new Date(NOW.getTime() + endsInMs),
      timeZone: "Europe/London",
      deliveryMode: "online",
      ...extra,
    },
    NOW,
  );

function renderLine(view: ReturnType<typeof sale>) {
  if (!view) throw new Error("expected a close line");
  return render(<SaleCloseLine close={view} />);
}

afterEach(() => {
  cleanup();
  clock.nowMs = null;
});

describe("SaleCloseLine", () => {
  it("prints the text the server drew until the clock is known", () => {
    renderLine(sale(2 * DAY));
    expect(screen.getByText("Closes in 2 days")).toBeInTheDocument();
  });

  it("redraws from the clock, with seconds and an urgent tone in the final hour", () => {
    const view = sale(42 * MINUTE + 8_000);
    clock.nowMs = NOW.getTime() + 38_000;
    const { container } = renderLine(view);
    expect(screen.getByText("Closes in 41 minutes 30 seconds")).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("data-urgent", "true");
  });

  it("is urgent on the first paint in the final hour, before the clock is known", () => {
    const view = sale(42 * MINUTE);
    expect(view?.tone).toBe("soon");
    const { container } = renderLine(view);
    expect(screen.getByText("Closes in 42 minutes")).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("data-urgent", "true");
  });

  it("is urgent on the first paint at a time with seconds, before the clock is known", () => {
    const view = sale(42 * MINUTE + 8_000);
    expect(view?.tone).toBe("soon");
    const { container } = renderLine(view);
    expect(container.firstElementChild).toHaveAttribute("data-urgent", "true");
  });

  it("is calm on the first paint outside the final hour", () => {
    const { container } = renderLine(sale(2 * DAY));
    expect(container.firstElementChild).not.toHaveAttribute("data-urgent");
  });

  it("moves on to lots closing now when the first close passes while the page is open", () => {
    const view = sale(MINUTE);
    clock.nowMs = NOW.getTime() + 2 * MINUTE;
    renderLine(view);
    expect(screen.getByText("Lots closing now")).toBeInTheDocument();
    expect(screen.queryByText(/closes now/i)).toBeNull();
  });

  it("shows the room icon, not the clock, while the room is running", () => {
    const view = sale(-21 * DAY, { deliveryMode: "hybrid", inRoomNow: true });
    const { container } = renderLine(view);
    expect(screen.getByText("In the room now")).toBeInTheDocument();
    expect(container.querySelector("svg.lucide-gavel")).not.toBeNull();
    expect(container.querySelector("svg.lucide-clock")).toBeNull();
  });
});

describe("saleCloseView", () => {
  it("carries the spec the client redraws from", () => {
    const spec: SaleCloseSpec | undefined = sale(2 * DAY, { sellingPlatform: "atg" })?.spec;
    expect(spec).toMatchObject({ external: true, zone: "Europe/London", inRoomNow: false });
  });

  it("has nothing to say for a sale run on ATG once its date has passed", () => {
    expect(sale(-DAY, { sellingPlatform: "atg" })).toBeNull();
  });
});
