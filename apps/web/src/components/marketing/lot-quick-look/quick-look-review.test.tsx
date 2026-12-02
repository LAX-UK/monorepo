import type { LotRailCardVM } from "@/components/sections/artwork/artwork-view-models";
import type { LotCardVM } from "@/components/sections/home/home-view-models";
import type { HomeLotCard } from "@/lib/home-sections/types";
import type { LotCardBidSale } from "@/lib/lot-card/lot-card-bid-action";
import type { CatalogLotVM } from "@auction/types";
import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lotQuickLookEnrichmentFromLot } from "./lot-quick-look-enrichment";
import {
  lotQuickLookFromHomeLot,
  lotQuickLookFromLot,
  lotQuickLookFromLotCardVM,
  lotQuickLookFromRailCard,
} from "./mappers";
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

  it("states no count at the starting price either, since the count is unknown", () => {
    const vm = lotQuickLookFromLot(lot({ currentPrice: "400.00" }));
    expect(quickLookPageView(vm, NOW)?.price.subLine).toBeNull();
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
        bidViewer: {
          signedIn: true,
          register: { href: "/sale/register", label: "Register to bid" },
        },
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
      bidViewer: { signedIn: true, register: { href: "/r", label: "Register to bid" } },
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

  it("moves from live to closing as the shared clock passes the close, without a reload", () => {
    const vm = lotQuickLookFromLot(lot({ endTime: "2026-11-16T12:00:30.000Z" }));
    const { result } = renderHook(() => {
      const now = useQuickLookNow(vm);
      return quickLookLifecycle(vm, now);
    });
    expect(result.current).toBe("live");
    act(() => {
      vi.advanceTimersByTime(41_000);
    });
    // The clock never declares a result: the lot is closing until the server closes it.
    expect(result.current).toBe("closing");
  });
});

describe("lifecycle and result never state a wrong fact", () => {
  const base: LotQuickLookVM = {
    id: "l",
    href: "/lot/l",
    title: "T",
    subtitle: "",
    imageUrl: null,
    imageAlt: "T",
    status: "active",
    startTime: "2026-11-01T00:00:00.000Z",
    endTime: "2026-11-16T11:59:00.000Z",
  };

  it("active, past endTime -> closing", () => {
    expect(quickLookLifecycle(base, NOW)).toBe("closing");
    expect(quickLookPageView(base, NOW)?.badge.label).toBe("Closing");
  });

  it("an ended lot with no known result reads Ended, never Not sold", () => {
    const vm = { ...base, status: "ended" as const };
    expect(quickLookLifecycle(vm, NOW)).toBe("endedPending");
    expect(quickLookPageView(vm, NOW)?.badge.label).toBe("Ended");
    expect(quickLookLifecycle({ ...vm, hasWinner: false }, NOW)).toBe("endedNoSale");
    expect(quickLookLifecycle({ ...vm, hasWinner: true }, NOW)).toBe("endedSold");
  });

  it("a card's lot with no winner field reads Ended", () => {
    const card = {
      id: "l",
      href: "/lot/l",
      title: "T",
      artistName: "A",
      imageUrl: null,
      imageAlt: "T",
      status: "ended",
      lotLabel: "Lot 1",
      priceLabel: "Estimate",
      priceFormatted: "£1",
    } as unknown as LotCardVM;
    expect(quickLookLifecycle(lotQuickLookFromLotCardVM(card), NOW)).toBe("endedPending");
    expect(quickLookLifecycle(lotQuickLookFromLotCardVM({ ...card, winnerId: null }), NOW)).toBe(
      "endedNoSale",
    );
  });

  it("a home card carries its result into the quick look", () => {
    const home = {
      id: "l",
      href: "/",
      title: "t",
      artistName: null,
      status: "ended",
      lotLabel: "Lot 1",
      estimate: null,
      imageUrl: null,
      line: { label: "Sold", value: "£3,000" },
    } as unknown as HomeLotCard;
    expect(quickLookLifecycle(lotQuickLookFromHomeLot({ ...home, hasWinner: true }), NOW)).toBe(
      "endedSold",
    );
    expect(quickLookLifecycle(lotQuickLookFromHomeLot({ ...home, hasWinner: false }), NOW)).toBe(
      "endedNoSale",
    );
    expect(quickLookLifecycle(lotQuickLookFromHomeLot({ ...home, resultPending: true }), NOW)).toBe(
      "endedPending",
    );
    expect(quickLookLifecycle(lotQuickLookFromHomeLot(home), NOW)).toBe("endedPending");
  });
});

describe("bid line with an unknown count", () => {
  const unknown = (over: Partial<CatalogLotVM> = {}) => lotQuickLookFromLot(lot(over));

  it("drops the whole line when bids exist but the count is unknown", () => {
    expect(quickLookPageView(unknown(), NOW)?.price.subLine).toBeNull();
  });

  it("drops it too for a first bid at the starting price", () => {
    const vm = unknown({ currentPrice: "400.00" });
    expect(quickLookPageView(vm, NOW)?.price.subLine).toBeNull();
  });

  it("keeps a known count", () => {
    const vm = {
      ...unknown(),
      price: { ...(unknown().price as NonNullable<LotQuickLookVM["price"]>), bidCount: 0 },
    };
    expect(quickLookPageView(vm as LotQuickLookVM, NOW)?.price.subLine).toBe("No bids yet");
  });
});

describe("one currency", () => {
  it("formats headline, estimate and next bid in the lot's currency", () => {
    const vm = lotQuickLookFromLot(
      lot({ marketingDetails: { estimate: { low: "1000", high: "2000", currency: "USD" } } }),
    );
    const view = quickLookPageView(
      { ...vm, price: { ...(vm.price as NonNullable<LotQuickLookVM["price"]>), nextBid: "950" } },
      NOW,
    );
    const text = [view?.price.amountText, ...(view?.rows.map((r) => r.value) ?? [])].join(" ");
    expect(text).toContain("US$900");
    expect(text).toContain("US$1,000–US$2,000");
    expect(text).toContain("US$950");
    expect(text).not.toContain("£");
  });
});

describe("sale time zone", () => {
  it("quotes the opening day in the sale's zone", () => {
    const vm: LotQuickLookVM = {
      id: "l",
      href: "/lot/l",
      title: "T",
      subtitle: "",
      imageUrl: null,
      imageAlt: "T",
      status: "scheduled",
      startTime: "2026-11-16T23:30:00.000Z",
    };
    const london = quickLookPageView(vm, NOW)?.badge.label;
    const tokyo = quickLookPageView(vm, NOW, "Asia/Tokyo")?.badge.label;
    expect(london).not.toBe(tokyo);
  });
});

describe("in-room lots opened from the lot page rail", () => {
  const rail = {
    id: "l1",
    href: "/lot/x/l1",
    imageUrl: null,
    lotNumber: 1,
    title: "Screenprint",
    artistName: null,
    estimateLine: null,
    saleId: "s",
    sellerId: "u",
    deliveryMode: "onsite",
  } as unknown as LotRailCardVM;

  it("never offers Bid", () => {
    const live = { status: "active" } as never;
    const room = lotQuickLookFromRailCard(rail, live, true);
    expect(room.inRoom).toBe(true);
    expect(quickLookMainAction(room, { isAuthenticated: true })).toBeNull();
    const online = lotQuickLookFromRailCard(rail, live);
    expect(quickLookMainAction(online, { isAuthenticated: true })).toMatchObject({
      kind: "bid",
    });
  });
});

describe("pending viewer read", () => {
  const vm = { ...lotQuickLookFromLot(lot({ status: "scheduled" })), href: "/lot/x" };
  const sale: LotCardBidSale = { status: "active", deliveryMode: "online" };
  const options: LotQuickLookOpenOptions = {
    isAuthenticated: true,
    watchedLotIds: [],
    bidSale: sale,
    bidViewer: null,
  };

  it("draws no main action until the viewer read arrives", () => {
    expect(quickLookMainAction(vm, options)).toBeNull();
    expect(
      quickLookMainAction(vm, { ...options, bidViewer: { signedIn: true, register: null } }),
    ).toMatchObject({ kind: "leave_bid" });
  });

  it("updates the footer when the read arrives while open", () => {
    const props = { vm, onCtaNavigate: vi.fn(), onSignInNavigate: vi.fn() };
    const { rerender } = render(<QuickLookFooter {...props} options={options} />);
    expect(screen.queryByRole("link", { name: "Leave a bid" })).toBeNull();
    rerender(
      <QuickLookFooter
        {...props}
        options={{ ...options, bidViewer: { signedIn: true, register: null } }}
      />,
    );
    expect(screen.getByRole("link", { name: "Leave a bid" })).toBeInTheDocument();
  });
});
