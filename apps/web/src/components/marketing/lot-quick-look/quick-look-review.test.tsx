import type { LotCardBidSale } from "@/lib/lot-card/lot-card-bid-action";
import type { CatalogLotVM } from "@auction/types";
import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lotQuickLookEnrichmentFromLot } from "./lot-quick-look-enrichment";
import { lotQuickLookFromLot } from "./mappers";
import { quickLookMainAction } from "./quick-look-bid-action";
import { QuickLookFooter } from "./quick-look-footer";
import { quickLookLifecycle, quickLookPageView } from "./quick-look-view";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";
import { useQuickLookNow } from "./use-quick-look-now";

const emit = vi.hoisted(() => vi.fn());
vi.mock("./lot-quick-look-analytics", () => ({ emitQuickLookCta: emit }));
vi.mock("@/lib/watchlist/use-watchlist-toggle", () => ({
  useWatchlistToggle: () => ({
    watching: false,
    busy: false,
    error: null,
    announce: null,
    toggle: vi.fn(),
    loginHref: "/login",
  }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    replace: _r,
    prefetch: _p,
    children,
    ...rest
  }: { href: string; replace?: boolean; prefetch?: boolean; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => {
  cleanup();
  emit.mockReset();
});

const NOW = new Date("2026-11-16T12:00:00.000Z");

function lot(over: Partial<CatalogLotVM> = {}): CatalogLotVM {
  return {
    id: "lot-1",
    title: "Blue Horizon",
    status: "active",
    currentPrice: "900.00",
    startingPrice: "400.00",
    medium: "Print",
    images: [],
    startTime: "2026-11-01T00:00:00.000Z",
    endTime: "2026-11-16T12:30:00.000Z",
    marketingDetails: { estimate: { low: "1000", high: "2000", currency: "GBP" } },
    ...over,
  } as unknown as CatalogLotVM;
}

describe("bid count", () => {
  it("is not invented: a lot with bids but no count states no count", () => {
    const vm = lotQuickLookFromLot(lot());
    expect(vm.price?.bidCount).toBeNull();
    const view = quickLookPageView(vm, NOW);
    expect(view?.price.label).toBe("Current bid");
    expect(view?.price.amountText).toBe("£900");
    expect(view?.price.subLine).toBeNull();
  });

  it("still says No bids yet when the price shows none", () => {
    const vm = lotQuickLookFromLot(lot({ currentPrice: "400.00" }));
    expect(quickLookPageView(vm, NOW)?.price.subLine).toBe("No bids yet");
  });

  it("is left unknown by enrichment too, with the lot's currency", () => {
    const price = lotQuickLookEnrichmentFromLot(lot() as never).price;
    expect(price?.bidCount).toBeNull();
    expect(price?.currency).toBe("GBP");
  });
});

describe("result on first paint", () => {
  const ended = { status: "ended" as const };
  it("reads Sold, Not sold and a result still open from the lot itself", () => {
    const sold = lotQuickLookFromLot(lot({ ...ended, hasWinner: true }));
    const unsold = lotQuickLookFromLot(lot({ ...ended, hasWinner: false }));
    const pending = lotQuickLookFromLot(lot({ ...ended, resultPending: true }));
    expect(quickLookPageView(sold, NOW)?.badge.label).toBe("Sold");
    expect(quickLookPageView(unsold, NOW)?.badge.label).toBe("Not sold");
    // A result still open is never shown as Not sold: the page says Ended and names no price.
    expect(quickLookLifecycle(pending, NOW)).toBe("endedPending");
    expect(quickLookPageView(pending, NOW)?.badge.label).toBe("Ended");
    expect(quickLookPageView(pending, NOW)?.price.amountText).toBeNull();
  });

  it("is sold when the payload carries a winner id, and pending beats a winner", () => {
    const winner = lotQuickLookFromLot(lot({ ...ended, winnerId: "u1" } as never));
    expect(winner.hasWinner).toBe(true);
    const both = lotQuickLookFromLot(lot({ ...ended, hasWinner: true, resultPending: true }));
    expect(both.resultPending).toBe(true);
    expect(both.hasWinner).toBeUndefined();
  });

  it("carries the same result through enrichment", () => {
    expect(
      lotQuickLookEnrichmentFromLot(lot({ ...ended, hasWinner: true }) as never),
    ).toMatchObject({
      hasWinner: true,
    });
    expect(
      lotQuickLookEnrichmentFromLot(lot({ ...ended, resultPending: true }) as never),
    ).toMatchObject({ resultPending: true });
  });
});

describe("footer action as the card has it", () => {
  const vm: LotQuickLookVM = { ...lotQuickLookFromLot(lot({ status: "scheduled" })) };
  const sale: LotCardBidSale = { status: "active", deliveryMode: "online" };
  const open: LotQuickLookOpenOptions = { isAuthenticated: true, watchedLotIds: [] };

  it("is Register to bid with the sale's register step", () => {
    expect(
      quickLookMainAction(vm, {
        ...open,
        bidSale: sale,
        registerStep: { href: "/sale/register", label: "Register to bid" },
      }),
    ).toMatchObject({ kind: "register", href: "/sale/register" });
  });

  it("is Leave a bid for a registered viewer, and nothing without the sale", () => {
    expect(quickLookMainAction(vm, { ...open, bidSale: sale })).toMatchObject({
      kind: "leave_bid",
    });
    expect(quickLookMainAction(vm, open)).toBeNull();
  });

  it("never offers Bid on an in-room lot, even an open one", () => {
    const room = { ...lotQuickLookFromLot(lot({ inRoomOnly: true })) };
    expect(room.inRoom).toBe(true);
    expect(quickLookMainAction(room, open)).toBeNull();
  });

  it("offers nothing when the opener's card offers nothing", () => {
    expect(
      quickLookMainAction({ ...vm, status: "active" }, { ...open, bidOffered: false }),
    ).toBeNull();
  });
});

describe("footer analytics", () => {
  const vm = { ...lotQuickLookFromLot(lot({ status: "scheduled" })), href: "/lot/x" };
  const base = { isAuthenticated: true, watchedLotIds: [] as string[] };

  function draw(options: LotQuickLookOpenOptions, v: LotQuickLookVM = vm) {
    render(
      <QuickLookFooter
        vm={v}
        options={options}
        onCtaNavigate={vi.fn()}
        onSignInNavigate={vi.fn()}
      />,
    );
  }

  it("sends the action kind: register, leave_bid, bid and sign_in", () => {
    draw({
      ...base,
      bidSale: { status: "active", deliveryMode: "online" },
      registerStep: { href: "/r", label: "Register to bid" },
    });
    fireEvent.click(screen.getByRole("link", { name: "Register to bid" }));
    expect(emit).toHaveBeenLastCalledWith("lot-1", "register");
    cleanup();

    draw({ ...base, bidSale: { status: "active", deliveryMode: "online" } });
    fireEvent.click(screen.getByRole("link", { name: "Leave a bid" }));
    expect(emit).toHaveBeenLastCalledWith("lot-1", "leave_bid");
    cleanup();

    draw(base, { ...vm, status: "active" });
    fireEvent.click(screen.getByRole("link", { name: "Bid" }));
    expect(emit).toHaveBeenLastCalledWith("lot-1", "bid");
    cleanup();

    draw({ ...base, isAuthenticated: false }, { ...vm, status: "active" });
    fireEvent.click(screen.getByRole("button", { name: "Sign in to bid" }));
    expect(emit).toHaveBeenLastCalledWith("lot-1", "sign_in");
  });
});

describe("status follows the shared clock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-16T11:59:50.000Z"));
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

  it("moves from live to ended as the shared clock passes the close, without a reload", () => {
    const vm = lotQuickLookFromLot(lot({ endTime: "2026-11-16T12:00:30.000Z" }));
    const { result } = renderHook(() => {
      const now = useQuickLookNow(vm);
      return quickLookLifecycle(vm, now);
    });
    expect(result.current).toBe("live");
    act(() => {
      vi.advanceTimersByTime(41_000);
    });
    expect(result.current).toBe("endedNoSale");
  });
});
