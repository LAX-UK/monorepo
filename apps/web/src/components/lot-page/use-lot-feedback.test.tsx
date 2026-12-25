import { LotPriceBlockView } from "@/components/lot-page/lot-price-block";
import { useLotFeedback } from "@/components/lot-page/use-lot-feedback";
import { type LotPageViewInput, buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/time/use-clock", () => ({
  useCountdown: () => null,
  useClockNow: () => null,
  useCountdownTick: () => null,
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const START = Date.parse("2026-11-01T12:00:00Z");

function viewOf(over: Partial<LotPageViewInput> = {}) {
  return buildLotPageView({
    lifecycle: "live",
    now: new Date(START),
    msLeft: 62 * 3_600_000,
    startsAt: "2026-10-30T18:00:00Z",
    endsAt: "2026-11-03T21:06:00Z",
    amounts: { starting: "4200.00", current: "7000.00", hammer: null, soldForWithPremium: null },
    estimate: { low: "6000", high: "9000" },
    bidCount: 6,
    reserve: "met",
    nextBid: "7250.00",
    extendedByMs: null,
    saleroom: null,
    signedIn: true,
    viewer: { ...NO_LOT_VIEWER, registration: "approved" },
    ...over,
  });
}

const actions = {
  bidEntry: <button type="button">Bid entry</button>,
  inRoomEntry: null,
  otherWays: null,
  salePaddle: null,
  lotId: "lot-1",
  artist: { id: "a1", name: "Anna Whitcombe" },
  signedIn: true,
  lotPath: "/lot/x/1",
  saleHref: "/sales/modern",
  saleLabel: "Back to the sale",
};

type Cue = Parameters<typeof useLotFeedback>[0];
const base: Cue = {
  live: true,
  lifecycle: "live",
  price: "7000.00",
  leading: false,
  extensions: 0,
};

/** The price block exactly as the page draws it, with the hook beside it as the time effects are. */
function Page(cue: Cue & { amount?: string }) {
  useLotFeedback(cue);
  const view = viewOf({
    amounts: {
      starting: "4200.00",
      current: cue.amount ?? cue.price,
      hammer: null,
      soldForWithPremium: null,
    },
  });
  return <LotPriceBlockView view={view} actions={actions} />;
}

const bid = (c: HTMLElement) => c.querySelector(".text-lax-28") as HTMLElement;
const clock = (c: HTMLElement) => c.querySelector("dt:has(svg) + dd") as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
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

describe("the lot page's quiet cues", () => {
  it("finds the current bid and the closing time in the markup the page draws", () => {
    const { container } = render(<Page {...base} />);
    expect(bid(container).textContent).toBe("£7,000");
    expect(clock(container)).not.toBeNull();
    expect(clock(container).previousElementSibling?.tagName).toBe("DT");
  });

  it("marks nothing for the price the page opened with", () => {
    const { container } = render(<Page {...base} />);
    expect(container.querySelector("[data-bid-tint], [data-clock-tint]")).toBeNull();
  });

  it("takes the first live reading as the baseline, not the placeholder before it", () => {
    const { container, rerender } = render(<Page {...base} live={false} price="0" />);
    rerender(<Page {...base} />);
    expect(container.querySelector("[data-bid-tint]")).toBeNull();
  });

  it("tints the current bid when someone else takes the lead, and restarts it on the next bid", () => {
    const { container, rerender } = render(<Page {...base} />);
    rerender(<Page {...base} price="7250.00" />);
    expect(bid(container).getAttribute("data-bid-tint")).toBe("1");
    expect(bid(container).textContent).toBe("£7,250");
    rerender(<Page {...base} price="7500.00" />);
    // The other animation: CSS restarts the fade with no timer.
    expect(bid(container).getAttribute("data-bid-tint")).toBe("2");
    rerender(<Page {...base} price="7750.00" />);
    expect(bid(container).getAttribute("data-bid-tint")).toBe("1");
  });

  it("never tints the viewer's own bid", () => {
    const { container, rerender } = render(<Page {...base} />);
    rerender(<Page {...base} price="7250.00" leading />);
    expect(container.querySelector("[data-bid-tint]")).toBeNull();
    // And a bid that follows theirs, from someone else, is marked as any other.
    rerender(<Page {...base} price="7500.00" />);
    expect(bid(container).getAttribute("data-bid-tint")).toBe("1");
  });

  it("never tints a lower price (a retraction, or a refresh that returns less)", () => {
    const { container, rerender } = render(<Page {...base} />);
    rerender(<Page {...base} price="6750.00" />);
    expect(container.querySelector("[data-bid-tint]")).toBeNull();
    // The baseline moved down, so a bid back up to the old price is higher than the baseline.
    rerender(<Page {...base} price="7000.00" />);
    expect(bid(container).getAttribute("data-bid-tint")).toBe("1");
  });

  it("does not tint the same price written another way", () => {
    const { container, rerender } = render(<Page {...base} price="7250" />);
    rerender(<Page {...base} price="7250.00" />);
    expect(container.querySelector("[data-bid-tint]")).toBeNull();
  });

  it("tints a higher price from another bidder, and not one while the viewer leads", () => {
    const { container, rerender } = render(<Page {...base} price="7000" />);
    rerender(<Page {...base} price="7250.00" />);
    expect(bid(container).getAttribute("data-bid-tint")).toBe("1");
    rerender(<Page {...base} price="7500.00" leading />);
    expect(bid(container).getAttribute("data-bid-tint")).toBe("1");
  });

  it("only marks a timed lot", () => {
    const first = render(<Page {...base} lifecycle="liveSaleroom" />);
    first.rerender(<Page {...base} lifecycle="liveSaleroom" price="7250.00" />);
    expect(first.container.querySelector("[data-bid-tint]")).toBeNull();
    first.unmount();
    for (const lifecycle of ["extended", "closing"] as const) {
      const next = render(<Page {...base} lifecycle={lifecycle} />);
      next.rerender(<Page {...base} lifecycle={lifecycle} price="7250.00" />);
      expect(bid(next.container).getAttribute("data-bid-tint")).toBe("1");
      next.unmount();
    }
  });

  it("leaves the words alone: it sets an attribute and nothing else", () => {
    const { container, rerender } = render(<Page {...base} />);
    const before = container.innerHTML.replace(/ data-[a-z-]+="\d"/g, "");
    rerender(<Page {...base} />);
    expect(container.innerHTML.replace(/ data-[a-z-]+="\d"/g, "")).toBe(before);
    expect(container.querySelector("[aria-live], [role='status']")).toBeNull();
  });

  it("tints the closing time for a late bid, at most once in five seconds", () => {
    const { container, rerender } = render(<Page {...base} extensions={0} />);
    expect(clock(container).hasAttribute("data-clock-tint")).toBe(false);
    rerender(<Page {...base} extensions={1} />);
    expect(clock(container).getAttribute("data-clock-tint")).toBe("1");
    // Another at once is inside the gap: the tint is not restarted.
    rerender(<Page {...base} extensions={2} />);
    expect(clock(container).getAttribute("data-clock-tint")).toBe("1");
    vi.advanceTimersByTime(5_100);
    rerender(<Page {...base} extensions={3} />);
    expect(clock(container).getAttribute("data-clock-tint")).toBe("2");
  });

  it("does not mark the closing time before the page is live", () => {
    const { container, rerender } = render(<Page {...base} live={false} extensions={0} />);
    rerender(<Page {...base} live={false} extensions={2} />);
    expect(container.querySelector("[data-clock-tint]")).toBeNull();
  });

  it("keeps the figure's classes free of any tint or timing", () => {
    const { container, rerender } = render(<Page {...base} />);
    rerender(<Page {...base} price="7250.00" />);
    expect(bid(container).className).not.toMatch(/bg-|duration-|transition-|animate-/);
    expect(clock(container).className).not.toMatch(/bg-|duration-|transition-|animate-/);
  });
});
