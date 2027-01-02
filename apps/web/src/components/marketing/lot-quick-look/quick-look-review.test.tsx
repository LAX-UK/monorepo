import { LotCardQuickLook } from "@/components/lot-card/lot-card-quick-look";
import type { LotRailCardVM } from "@/components/sections/artwork/artwork-view-models";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import type { HomeLotCard } from "@/lib/home-sections/types";
import type { LotCardBidSale } from "@/lib/lot-card/lot-card-bid-action";
import { lotCardLineModel } from "@/lib/lot-card/lot-card-line";
import { mapSiblingsToRailVM } from "@/lib/marketing/artwork/view-models/rail";
import type { CatalogLotVM, Lot } from "@auction/types";
import { createClockSource, createClockStore, replaceDefaultClockStore } from "@auction/ui/clock";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeLotQuickLookEnrichment } from "./fetch-lot-quick-look-enrichment.client";
import { lotQuickLookFromHomeLot } from "./home-lot-quick-look";
import { LotQuickLookProvider, useLotQuickLook } from "./lot-quick-look-context";
import { lotQuickLookEnrichmentFromLot } from "./lot-quick-look-enrichment";
import {
  lotQuickLookFromLot,
  lotQuickLookFromRailCard,
  lotQuickLookFromSaleLotCard,
} from "./mappers";
import { quickLookMainAction, quickLookMainActionPending } from "./quick-look-bid-action";
import { QuickLookFooter } from "./quick-look-footer";
import { QuickLookPriceBlock } from "./quick-look-price";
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
vi.mock("./lot-quick-look-dialog.lazy", () => ({ preloadLotQuickLookDialog: vi.fn() }));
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

type ActionOptions = Parameters<typeof quickLookMainAction>[1];

/** The main action as the dialog decides it: with the lot page's lifecycle for the lot now. */
function mainAction(vm: LotQuickLookVM, options: ActionOptions) {
  return quickLookMainAction(vm, options, quickLookPageView(vm, NOW)?.lifecycle ?? null);
}

/** The footer as the dialog draws it, with the action it decided. */
function Footer(props: Omit<ComponentProps<typeof QuickLookFooter>, "action" | "mayTakePart">) {
  return <QuickLookFooter {...props} mayTakePart action={mainAction(props.vm, props.options)} />;
}

function lot(over: Partial<CatalogLotVM> = {}): CatalogLotVM {
  return {
    id: "lot-1",
    title: "Blue Horizon",
    status: "active",
    currentPrice: "900.00",
    startingPrice: "400.00",
    medium: "Print",
    images: [],
    imageAlts: [],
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

  it("is left unknown by enrichment too, with the charge and estimate currencies", () => {
    const price = lotQuickLookEnrichmentFromLot(lot() as never).price;
    expect(price?.bidCount).toBeNull();
    expect(price?.chargeCurrency).toBe("GBP");
    expect(price?.estimateCurrency).toBe("GBP");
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

describe("sold price", () => {
  const sold = { status: "ended" as const, hasWinner: true, endTime: "2026-11-10T12:00:00.000Z" };

  it("leads with Sold for the buyer's price with premium, as the card states it", () => {
    const source = lot({ ...sold, buyerPremiumRate: "0.25" });
    const card = lotCardLineModel(source as never, NOW);
    const fromList = quickLookPageView(lotQuickLookFromLot(source), NOW)?.price;
    // A card with no figures of its own, filled by the lot's read.
    const { price: _cardPrice, ...cardOnly } = lotQuickLookFromLot(source);
    const fromRead = quickLookPageView(
      mergeLotQuickLookEnrichment(cardOnly, lotQuickLookEnrichmentFromLot(source as never)),
      NOW,
    )?.price;
    expect(card.label).toBe("Sold for");
    expect(fromList).toMatchObject({ label: card.label, amountText: card.value });
    expect(fromRead).toMatchObject({ label: card.label, amountText: card.value });
    expect(fromList?.amountText).toBe("£1,125");
  });

  it("takes the server's total when the lot carries checkout pricing", () => {
    const source = lot({ ...sold, checkoutPricing: { totalMajor: "1180.00" } as never });
    expect(lotQuickLookFromLot(source).price?.soldForWithPremium).toBe("1180.00");
    expect(lotQuickLookEnrichmentFromLot(source as never).price?.soldForWithPremium).toBe(
      "1180.00",
    );
  });

  it("states no premium figure for an unsold lot", () => {
    const source = lot({ status: "ended", hasWinner: false, buyerPremiumRate: "0.25" });
    expect(lotQuickLookFromLot(source).price?.soldForWithPremium).toBeUndefined();
  });
});

describe("an ended lot's own read", () => {
  const ended = { status: "ended" as const, endTime: "2026-11-10T12:00:00.000Z" };

  it("replaces a stale result pending with the result it reads", () => {
    const stale = lotQuickLookFromLot(lot({ ...ended, resultPending: true }));
    const read = lotQuickLookEnrichmentFromLot(
      lot({ ...ended, hasWinner: true, buyerPremiumRate: "0.25" }) as never,
    );
    const merged = mergeLotQuickLookEnrichment(stale, read);
    expect(merged.resultPending).toBeUndefined();
    expect(merged.hasWinner).toBe(true);
    expect(quickLookPageView(merged, NOW)?.badge.label).toBe("Sold");
    expect(quickLookPageView(merged, NOW)?.price).toMatchObject({
      label: "Sold for",
      amountText: "£1,125",
    });
  });

  it("fills in the artist from the read, and never replaces the opener's own", () => {
    const card = lotQuickLookFromLot(lot({ ...ended }));
    expect(card.artist).toBeUndefined();
    expect(mergeLotQuickLookEnrichment(card, { artist: "Ada Moreau" }).artist).toBe("Ada Moreau");
    expect(
      mergeLotQuickLookEnrichment({ ...card, artist: "Ada Moore" }, { artist: "Ada Moreau" })
        .artist,
    ).toBe("Ada Moore");
  });

  it("drops a result the opener had when the read knows none", () => {
    const stale = lotQuickLookFromLot(lot({ ...ended, hasWinner: true, buyerPremiumRate: "0.25" }));
    const { price: _price, ...readWithoutPrice } = lotQuickLookEnrichmentFromLot(
      lot(ended) as never,
    );
    const merged = mergeLotQuickLookEnrichment(stale, readWithoutPrice);
    expect(merged.hasWinner).toBeUndefined();
    expect(merged.resultPending).toBeUndefined();
    expect(merged.price?.soldForWithPremium).toBeUndefined();
    expect(quickLookPageView(merged, NOW)?.badge.label).toBe("Ended");
  });

  it("keeps the opener's result when the read is not of an ended lot", () => {
    const vm = lotQuickLookFromLot(lot({ ...ended, hasWinner: true }));
    expect(mergeLotQuickLookEnrichment(vm, { medium: "Print" }).hasWinner).toBe(true);
  });
});

describe("footer action as the card has it", () => {
  const vm: LotQuickLookVM = { ...lotQuickLookFromLot(lot({ status: "scheduled" })) };
  const sale: LotCardBidSale = { status: "active", deliveryMode: "online" };
  const open: LotQuickLookOpenOptions = { isAuthenticated: true, watchedLotIds: [] };

  it("is Register to bid with the sale's register step", () => {
    expect(
      mainAction(vm, {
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
    expect(mainAction(vm, { ...open, bidSale: sale })).toMatchObject({
      kind: "leave_bid",
    });
    expect(mainAction(vm, open)).toBeNull();
  });

  it("never offers Bid on an in-room lot, even an open one", () => {
    const room = { ...lotQuickLookFromLot(lot({ inRoomOnly: true })) };
    expect(room.inRoom).toBe(true);
    expect(mainAction(room, open)).toBeNull();
  });

  it("offers nothing when the opener's card offers nothing", () => {
    expect(mainAction({ ...vm, status: "active" }, { ...open, bidOffered: false })).toBeNull();
  });
});

describe("footer analytics", () => {
  const vm = { ...lotQuickLookFromLot(lot({ status: "scheduled" })), href: "/lot/x" };
  const base = { isAuthenticated: true, watchedLotIds: [] as string[] };

  function draw(options: LotQuickLookOpenOptions, v: LotQuickLookVM = vm) {
    render(<Footer vm={v} options={options} onCtaNavigate={vi.fn()} onSignInNavigate={vi.fn()} />);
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

  it("a home card carries its result into the quick look", () => {
    const home = {
      id: "l",
      href: "/",
      title: "t",
      artistName: null,
      status: "ended",
      lotLabel: "Lot 1",
      estimate: null,
      image: { src: null },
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

describe("currency", () => {
  it("prints bids in the charge currency and only the estimate in its own", () => {
    const vm = lotQuickLookFromLot(
      lot({ marketingDetails: { estimate: { low: "1000", high: "2000", currency: "USD" } } }),
    );
    const view = quickLookPageView(
      { ...vm, price: { ...(vm.price as NonNullable<LotQuickLookVM["price"]>), nextBid: "950" } },
      NOW,
    );
    const values = view?.rows.map((r) => r.value) ?? [];
    expect(view?.price.amountText).toBe("£900");
    expect(values).toContain("US$1,000–US$2,000");
    expect(values).toContain("£950");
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
    const tokyo = quickLookPageView({ ...vm, timeZone: "Asia/Tokyo" }, NOW)?.badge.label;
    expect(london).not.toBe(tokyo);
  });
});

describe("in-room lots opened from the lot page rail, per card", () => {
  function railLot(id: string, over: Partial<Lot> = {}): Lot {
    return {
      id,
      saleId: "sale-1",
      title: `Lot ${id}`,
      lotNumber: 1,
      images: [],
      imageAlts: [],
      currentPrice: "100.00",
      status: "active",
      sellerId: "seller-1",
      artistId: null,
      marketingDetails: {},
      ...over,
    } as unknown as Lot;
  }
  const live = {
    status: "active",
    endTime: "2026-11-16T12:30:00.000Z",
    currentBidLabel: "Current bid",
    currentBidValue: "£100",
  } as never;
  const signedIn = { isAuthenticated: true, watchedLotIds: [] };

  it("offers Bid on an online seller-rail lot shown on an in-room lot's page", () => {
    const current = railLot("current", { saleId: "room", inRoomOnly: true });
    // Too few sale siblings: the rail falls back to the seller's lots from other sales.
    const rail = mapSiblingsToRailVM(
      current,
      { id: "room", title: "Room sale", deliveryMode: "onsite" },
      [current],
      [railLot("other", { saleId: "online-sale" })],
      () => null,
    );
    expect(rail.mode).toBe("seller");
    const card = rail.cards[0] as LotRailCardVM;
    expect(card.inRoomOnly).toBeUndefined();
    expect(mainAction(lotQuickLookFromRailCard(card, live), signedIn)).toMatchObject({
      kind: "bid",
    });
  });

  it("offers no Bid on an in-room rail lot shown on an online lot's page", () => {
    const current = railLot("current");
    const rail = mapSiblingsToRailVM(
      current,
      { id: "sale-1", title: "Online sale", deliveryMode: "online" },
      [current, railLot("room", { inRoomOnly: true })],
      [],
      () => null,
    );
    const card = rail.cards[0] as LotRailCardVM;
    expect(card.inRoomOnly).toBe(true);
    const vm = lotQuickLookFromRailCard(card, live);
    expect(vm.inRoom).toBe(true);
    expect(mainAction(vm, signedIn)).toBeNull();
  });

  it("marks every card of an in-room sale's own rail", () => {
    const current = railLot("current");
    const rail = mapSiblingsToRailVM(
      current,
      { id: "sale-1", title: "Room sale", deliveryMode: "onsite" },
      [current, railLot("a")],
      [],
      () => null,
    );
    expect(rail.cards[0]?.inRoomOnly).toBe(true);
  });
});

describe("closing lot", () => {
  it("offers no Bid once the clock has passed the close and the server has not ended it", () => {
    const vm = lotQuickLookFromLot(lot({ endTime: "2026-11-16T11:59:00.000Z" }));
    expect(quickLookLifecycle(vm, NOW)).toBe("closing");
    expect(mainAction(vm, { isAuthenticated: true })).toBeNull();
    expect(mainAction(vm, { isAuthenticated: false })).toBeNull();
  });
});

describe("placeholder status", () => {
  const signedIn = { isAuthenticated: true, watchedLotIds: [] };
  const railCard = {
    id: "l1",
    href: "/lot/x/l1",
    imageUrl: null,
    lotNumber: 1,
    title: "Screenprint",
    artistName: null,
    estimateLine: "£1,000–£2,000",
    saleId: "s",
    sellerId: "u",
  } as unknown as LotRailCardVM;
  const saleCard = {
    pending: true,
    id: "l2",
    href: "/lot/x/l2",
    lotLabel: "Lot 2",
    title: "Etching",
    imageUrl: null,
    imageAlt: "Etching",
    estimateValue: "£500–£700",
    currentBidLabel: "",
    currentBidValue: "",
    cardLine: { label: "", value: null, time: "none", startsAt: null, endsAt: null },
    status: "scheduled",
    startTime: "2026-11-01T00:00:00.000Z",
    endTime: null,
    artistOrMedium: null,
  } as unknown as SaleLotCardVM;

  it("is pending on a rail card before its live read and a cached sale card", () => {
    for (const vm of [lotQuickLookFromRailCard(railCard), lotQuickLookFromSaleLotCard(saleCard)]) {
      expect(vm.pending).toBe(true);
      expect(quickLookPageView(vm, NOW)).toBeNull();
      expect(mainAction(vm, signedIn)).toBeNull();
    }
    expect(
      lotQuickLookFromRailCard(railCard, { status: "active" } as never).pending,
    ).toBeUndefined();
  });

  it("shows no badge, figures or action while read: placeholder bars only", () => {
    const vm = lotQuickLookFromSaleLotCard(saleCard);
    render(<QuickLookPriceBlock vm={vm} view={null} enriching />);
    const block = screen.getByRole("region", { name: "Price and bidding" });
    expect(block).toHaveAttribute("aria-busy", "true");
    expect(block.textContent).toBe("");
    expect(screen.queryByText(/Opens/)).toBeNull();
  });

  it("shows the card's known facts and no status if the read fails", () => {
    const vm = mergeLotQuickLookEnrichment(lotQuickLookFromSaleLotCard(saleCard), null);
    expect(vm.pending).toBe(true);
    render(<QuickLookPriceBlock vm={vm} view={quickLookPageView(vm, NOW)} />);
    expect(screen.getByText("£500–£700")).toBeInTheDocument();
    expect(screen.queryByText(/Opens|Live|Ended|Starting bid/)).toBeNull();
  });

  it("states the real status once the lot's read answers", () => {
    const vm = mergeLotQuickLookEnrichment(lotQuickLookFromSaleLotCard(saleCard), {
      status: "active",
      endTime: "2026-11-16T12:30:00.000Z",
    });
    expect(vm.pending).toBeUndefined();
    expect(quickLookPageView(vm, NOW)?.badge.label).toBe("Live");
    expect(mainAction(vm, signedIn)).toMatchObject({ kind: "bid" });
  });
});

describe("time zone from every source", () => {
  it("is carried by the lot's own read, the sale card, the rail card and the home card", () => {
    const zone = "Asia/Tokyo";
    expect(lotQuickLookEnrichmentFromLot({ ...lot(), timeZone: zone } as never).timeZone).toBe(
      zone,
    );
    expect(
      lotQuickLookFromSaleLotCard({
        cardLine: { external: false },
        timeZone: zone,
      } as unknown as SaleLotCardVM).timeZone,
    ).toBe(zone);
    expect(
      lotQuickLookFromRailCard({ id: "r", timeZone: zone } as unknown as LotRailCardVM).timeZone,
    ).toBe(zone);
    expect(
      lotQuickLookFromHomeLot({
        id: "h",
        image: { src: null },
        line: {},
        timeZone: zone,
      } as unknown as HomeLotCard).timeZone,
    ).toBe(zone);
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
    expect(mainAction(vm, options)).toBeNull();
    expect(
      mainAction(vm, { ...options, bidViewer: { signedIn: true, register: null } }),
    ).toMatchObject({ kind: "leave_bid" });
  });

  it("updates the footer when the read arrives while open", () => {
    const props = { vm, onCtaNavigate: vi.fn(), onSignInNavigate: vi.fn() };
    const { rerender } = render(<Footer {...props} options={options} />);
    expect(screen.queryByRole("link", { name: "Leave a bid" })).toBeNull();
    rerender(
      <Footer {...props} options={{ ...options, bidViewer: { signedIn: true, register: null } }} />,
    );
    expect(screen.getByRole("link", { name: "Leave a bid" })).toBeInTheDocument();
  });
});

describe("quick look opened before the viewer read (/me)", () => {
  const sale: LotCardBidSale = { status: "active", deliveryMode: "online" };
  const pendingOptions: LotQuickLookOpenOptions = {
    isAuthenticated: false,
    watchedLotIds: [],
    bidSale: sale,
    bidViewer: null,
  };

  it("draws no action on an active lot, whatever the page-level sign-in says", () => {
    const vm = lotQuickLookFromLot(lot());
    expect(mainAction(vm, pendingOptions)).toBeNull();
    expect(mainAction(vm, { ...pendingOptions, isAuthenticated: true })).toBeNull();
    // View lot keeps the variant it will have beside the action that is coming.
    expect(quickLookMainActionPending(vm, pendingOptions, "live", false)).toBe(true);
  });

  it("reads signed in or out from the viewer read, not the page flag", () => {
    const vm = lotQuickLookFromLot(lot());
    const signedOut = {
      ...pendingOptions,
      isAuthenticated: true,
      bidViewer: { signedIn: false, register: null },
    };
    expect(mainAction(vm, signedOut)).toEqual({ kind: "sign_in", label: "Sign in to bid" });
    const signedIn = { ...pendingOptions, bidViewer: { signedIn: true, register: null } };
    expect(mainAction(vm, signedIn)).toMatchObject({ kind: "bid" });
    expect(quickLookMainActionPending(vm, signedIn, "live", false)).toBe(false);
  });

  it("has no pending action on an ended lot, so View lot is the primary", () => {
    const vm = lotQuickLookFromLot(lot({ status: "ended" }));
    expect(quickLookMainActionPending(vm, pendingOptions, "endedNoSale", false)).toBe(false);
  });

  function Probe() {
    const { session } = useLotQuickLook();
    return <output data-testid="probe">{JSON.stringify(session?.options ?? null)}</output>;
  }

  function Opener({ vm, options }: { vm: LotQuickLookVM; options: LotQuickLookOpenOptions }) {
    return (
      <LotQuickLookProvider>
        <LotCardQuickLook vm={vm} options={options} />
        <Probe />
      </LotQuickLookProvider>
    );
  }

  function openOptions() {
    return JSON.parse(screen.getByTestId("probe").textContent ?? "null") as LotQuickLookOpenOptions;
  }

  it.each([
    ["active", lot()],
    ["scheduled", lot({ status: "scheduled" })],
  ])("updates an open quick look on a %s lot when the read arrives", (_status, source) => {
    const vm = lotQuickLookFromLot(source);
    const { rerender } = render(<Opener vm={vm} options={pendingOptions} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick look at/ }));
    expect(openOptions().bidViewer).toBeNull();
    expect(mainAction(vm, openOptions())).toBeNull();

    rerender(
      <Opener
        vm={vm}
        options={{
          ...pendingOptions,
          isAuthenticated: true,
          watchedLotIds: [vm.id],
          bidViewer: { signedIn: true, register: null },
        }}
      />,
    );
    const synced = openOptions();
    expect(synced.isAuthenticated).toBe(true);
    expect(synced.watchedLotIds).toEqual([vm.id]);
    expect(mainAction(vm, synced)).toMatchObject({
      kind: vm.status === "active" ? "bid" : "leave_bid",
    });
  });

  it("drops the action from an open quick look when the viewer may no longer take part", () => {
    const vm = lotQuickLookFromLot(lot());
    const signedIn = {
      ...pendingOptions,
      isAuthenticated: true,
      bidViewer: { signedIn: true, register: null },
      bidOffered: true,
    };
    const { rerender } = render(<Opener vm={vm} options={signedIn} />);
    fireEvent.click(screen.getByRole("button", { name: /Quick look at/ }));
    expect(mainAction(vm, openOptions())).toMatchObject({ kind: "bid" });

    rerender(<Opener vm={vm} options={{ ...signedIn, bidOffered: false }} />);
    expect(openOptions().bidOffered).toBe(false);
    expect(mainAction(vm, openOptions())).toBeNull();
  });

  it("keeps the same session when the opener re-renders with equal options", () => {
    const vm = lotQuickLookFromLot(lot());
    const viewer = { signedIn: true, register: null };
    const { rerender } = render(
      <Opener vm={vm} options={{ ...pendingOptions, bidViewer: viewer }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Quick look at/ }));
    const before = screen.getByTestId("probe").textContent;
    rerender(<Opener vm={vm} options={{ ...pendingOptions, bidViewer: { ...viewer } }} />);
    expect(screen.getByTestId("probe").textContent).toBe(before);
  });
});
