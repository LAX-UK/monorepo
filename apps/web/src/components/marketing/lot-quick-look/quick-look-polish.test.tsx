import { AuthSessionContext } from "@/lib/auth/auth-session-provider";
import type { SessionUser } from "@/lib/data/contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogLotCardExtras } from "./catalog-lot-card-extras";
import { lotQuickLookFromLot } from "./mappers";
import { QuickLookWatchButton } from "./quick-look-actions";
import { quickLookMainAction } from "./quick-look-bid-action";
import { QuickLookMetaPanel } from "./quick-look-dialog-sections";
import { quickLookBackLabel } from "./quick-look-dialog-utils";
import { QuickLookFooter } from "./quick-look-footer";
import { QuickLookPriceBlock } from "./quick-look-price";
import {
  distinctDescription,
  quickLookFactsLine,
  quickLookLifecycle,
  quickLookPageView,
} from "./quick-look-view";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";

/** The lot page's lifecycle for an open lot that takes bids. */
const OPEN = "live" as const;

const toggle = vi.hoisted(() => vi.fn());
const watchState = vi.hoisted(() => ({ watching: false }));

vi.mock("@/lib/watchlist/use-watchlist-toggle", () => ({
  useWatchlistToggle: ({ loginNextPath }: { loginNextPath: string }) => ({
    watching: watchState.watching,
    busy: false,
    error: null,
    announce: null,
    toggle,
    loginHref: `/login?next=${encodeURIComponent(loginNextPath)}`,
  }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    replace: _replace,
    prefetch: _prefetch,
    children,
    ...rest
  }: {
    href: string;
    replace?: boolean;
    prefetch?: boolean;
    children?: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("./lot-quick-look-analytics", () => ({ emitQuickLookCta: vi.fn() }));

afterEach(() => {
  cleanup();
  watchState.watching = false;
  toggle.mockReset();
});

const NOW = new Date("2026-11-16T12:00:00.000Z");

const baseVm: LotQuickLookVM = {
  id: "lot-1",
  href: "/lot/blue-horizon",
  title: "Blue Horizon",
  subtitle: "Woodblock print, ink and colour on paper",
  imageUrl: null,
  imageAlt: "Blue Horizon",
  status: "active",
  startTime: "2026-11-01T00:00:00.000Z",
  endTime: "2026-11-16T12:30:00.000Z",
  medium: "Woodblock print, ink and colour on paper",
  dimensions: "25 x 37 cm",
  price: {
    starting: "400",
    current: "900",
    estimate: { low: "1000", high: "2000" },
    bidCount: 3,
    nextBid: "950",
    chargeCurrency: "GBP",
  },
};

const signedIn: LotQuickLookOpenOptions = { isAuthenticated: true, watchedLotIds: [] };
const signedOut: LotQuickLookOpenOptions = { isAuthenticated: false, watchedLotIds: [] };

describe("watch heart", () => {
  const props = {
    lotId: "lot-1",
    lotTitle: "Blue Horizon",
    loginNextPath: "/lot/blue-horizon",
    onSignInNavigate: vi.fn(),
  };

  it("is an outline heart with the existing label while unsaved", () => {
    render(<QuickLookWatchButton {...props} initialWatching={false} isAuthenticated />);
    const button = screen.getByRole("button", { name: "Watch Blue Horizon" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button.className).toContain("size-lax-control-lg");
    const heart = button.querySelector("svg");
    expect(heart?.getAttribute("class")).toContain("fill-transparent");
    expect(heart).not.toHaveAttribute("data-saved");
  });

  it("is filled in the Bid accent only when saved", () => {
    watchState.watching = true;
    render(<QuickLookWatchButton {...props} initialWatching isAuthenticated />);
    const button = screen.getByRole("button", { name: "Stop watching Blue Horizon" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    const heart = button.querySelector("svg");
    expect(heart).toHaveAttribute("data-saved");
    expect(heart?.getAttribute("class")).toContain("fill-product-accent");
    expect(heart?.getAttribute("class")).not.toContain("--brand-accent-bid");
    expect(heart?.getAttribute("class")).not.toContain("live-red");
  });

  it("toggles on press and, signed out, goes to sign-in instead", () => {
    const { unmount } = render(
      <QuickLookWatchButton {...props} initialWatching={false} isAuthenticated />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Watch Blue Horizon" }));
    expect(toggle).toHaveBeenCalledTimes(1);
    unmount();

    render(<QuickLookWatchButton {...props} initialWatching={false} isAuthenticated={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in to watch Blue Horizon" }));
    expect(props.onSignInNavigate).toHaveBeenCalledWith("/login?next=%2Flot%2Fblue-horizon");
  });
});

describe("medium is shown once", () => {
  it("drops a description that repeats the medium, ignoring case and spacing", () => {
    expect(distinctDescription("Woodblock print", "  woodblock PRINT ")).toBeNull();
    expect(distinctDescription("Woodblock print", "Printed in 1830")).toBe("Printed in 1830");
    expect(distinctDescription(null, "")).toBeNull();
  });

  it("puts medium and dimensions in one facts line, as the lot page does", () => {
    expect(quickLookFactsLine(baseVm)).toBe(
      "Woodblock print, ink and colour on paper · 25 × 37 cm",
    );
  });

  it("renders the medium text once in the panel", () => {
    render(
      <QuickLookMetaPanel
        vm={baseVm}
        view={quickLookPageView(baseVm, NOW)}
        enriching={false}
        deckDirection={null}
        contextLabel="Quick look"
        contextId="ctx"
        statusId="status"
        deckIndex={0}
        deckLength={1}
        onClose={vi.fn()}
        onCtaNavigate={vi.fn()}
        onDeckPrev={vi.fn()}
        onDeckNext={vi.fn()}
      />,
    );
    expect(screen.getAllByText(/Woodblock print, ink and colour on paper/)).toHaveLength(1);
  });
});

describe("subtitle", () => {
  it("is never invented: a lot with no medium has none, and the panel draws no line for it", () => {
    const vm = lotQuickLookFromLot({
      id: "watch-1",
      title: "Steel wristwatch",
      status: "active",
      currentPrice: "900.00",
      startingPrice: "400.00",
      medium: null,
      images: [],
      imageAlts: [],
      startTime: "2026-11-01T00:00:00.000Z",
      endTime: "2026-11-16T12:30:00.000Z",
      marketingDetails: {},
    } as never);
    expect(vm.subtitle).toBe("");
    render(
      <QuickLookMetaPanel
        vm={vm}
        view={quickLookPageView(vm, NOW)}
        enriching={false}
        deckDirection={null}
        contextLabel="Quick look"
        contextId="ctx"
        statusId="status"
        deckIndex={0}
        deckLength={1}
        onClose={vi.fn()}
        onCtaNavigate={vi.fn()}
        onDeckPrev={vi.fn()}
        onDeckNext={vi.fn()}
      />,
    );
    const heading = screen.getByRole("heading", { name: "Steel wristwatch" });
    expect(heading.nextElementSibling).toBeNull();
    expect(screen.queryByText("Contemporary")).toBeNull();
  });
});

describe("status badge and time row by lifecycle", () => {
  it("classifies as the lot page does", () => {
    expect(quickLookLifecycle(baseVm, NOW)).toBe("live");
    expect(quickLookLifecycle({ ...baseVm, status: "ended", hasWinner: false }, NOW)).toBe(
      "endedNoSale",
    );
    expect(quickLookLifecycle({ ...baseVm, status: "ended", hasWinner: true }, NOW)).toBe(
      "endedSold",
    );
    expect(quickLookLifecycle({ ...baseVm, status: "voided" }, NOW)).toBe("withdrawn");
    expect(quickLookLifecycle({ ...baseVm, inRoom: true }, NOW)).toBe("inRoomLive");
  });

  it("uses the lot page badge copy with the live dot for a live lot", () => {
    const view = quickLookPageView(baseVm, NOW);
    expect(view?.badge).toEqual({ label: "Live", tone: "neutral", dot: true });
  });

  it("counts to the close, with seconds under seven days, in the lot page's wording", () => {
    const view = quickLookPageView(baseVm, NOW);
    const time = view?.rows.find((row) => row.clock);
    expect(time?.label).toBe("Closing soon");
    expect(time?.countdown?.kind).toBe("closes");
  });

  it("shows seconds in the final minute, per the shared countdown rule", () => {
    const soon = { ...baseVm, endTime: "2026-11-16T12:00:30.000Z" };
    const time = quickLookPageView(soon, NOW)?.rows.find((row) => row.clock);
    expect(time?.value).toMatch(/s/);
  });

  it("tells the day, not a count, beyond a week", () => {
    const far = { ...baseVm, endTime: "2026-12-30T12:00:00.000Z" };
    const time = quickLookPageView(far, NOW)?.rows.find((row) => row.clock);
    expect(time?.label).toBe("Closes");
  });

  it("has an Ended row and no clock for an ended lot, and no row for a withdrawn one", () => {
    const ended = quickLookPageView({ ...baseVm, status: "ended", hasWinner: false }, NOW);
    expect(ended?.badge.label).toBe("Not sold");
    expect(ended?.rows.find((row) => row.label === "Ended")).toBeTruthy();
    expect(quickLookPageView({ ...baseVm, status: "voided" }, NOW)?.rows).toEqual([]);
  });

  it("has no view for a lot run on ATG", () => {
    expect(quickLookPageView({ ...baseVm, external: true }, NOW)).toBeNull();
  });
});

function renderPrice(vm: LotQuickLookVM) {
  render(<QuickLookPriceBlock vm={vm} view={quickLookPageView(vm, NOW)} />);
  return screen.queryByRole("region", { name: "Price and bidding" });
}

describe("price block", () => {
  it("is one lot page card: headline, bid count line, estimate and next bid", () => {
    const card = renderPrice(baseVm);
    expect(card).not.toBeNull();
    const region = within(card as HTMLElement);
    expect(card?.className).toContain("rounded-lax-card");
    expect(card?.className).toContain("bg-lax-surface");
    expect(region.getByText("Current bid")).toBeInTheDocument();
    expect(region.getByText("£900")).toBeInTheDocument();
    expect(region.getByText("3 bids")).toBeInTheDocument();
    expect(region.getByText("Estimate")).toBeInTheDocument();
    expect(region.getByText("£1,000–£2,000")).toBeInTheDocument();
    expect(region.getByText("Next bid")).toBeInTheDocument();
    expect(region.getByText("£950")).toBeInTheDocument();
  });

  it("leads with the starting bid before any bid", () => {
    const card = renderPrice({
      ...baseVm,
      price: {
        ...(baseVm.price as NonNullable<LotQuickLookVM["price"]>),
        bidCount: 0,
        current: "400",
      },
    });
    expect(within(card as HTMLElement).getByText("Starting bid")).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText("No bids yet")).toBeInTheDocument();
  });

  it("says Sold for on a sold lot and Not sold wording on an unsold one", () => {
    const sold = renderPrice({ ...baseVm, status: "ended", hasWinner: true });
    expect(within(sold as HTMLElement).getByText("Hammer price")).toBeInTheDocument();
    cleanup();
    const unsold = renderPrice({ ...baseVm, status: "ended", hasWinner: false });
    expect(
      within(unsold as HTMLElement).getByText("This work did not sell in this sale"),
    ).toBeInTheDocument();
  });

  it("says a withdrawn lot is withdrawn and shows no figures", () => {
    const card = renderPrice({ ...baseVm, status: "voided" });
    expect(
      within(card as HTMLElement).getByText("This lot was withdrawn from the sale"),
    ).toBeInTheDocument();
    expect(within(card as HTMLElement).queryByText("£900")).toBeNull();
  });

  it("says the lot is in the room and offers no next bid for an in-room lot", () => {
    const card = renderPrice({ ...baseVm, inRoom: true });
    const region = within(card as HTMLElement);
    expect(region.getByText("In the room")).toBeInTheDocument();
    expect(region.queryByText("Next bid")).toBeNull();
  });

  it("falls back to the printed text in the same grid when a source has no figures", () => {
    const { price: _price, ...bare } = baseVm;
    const card = renderPrice({
      ...bare,
      estimateLabel: "Estimate",
      estimateValue: "$1k – $2k",
      currentBidLabel: "Current bid",
      currentBidValue: "$900",
      minNextBidLabel: "Min. next bid",
      minNextBidValue: "$950",
    });
    const region = within(card as HTMLElement);
    expect(region.getByText("$900")).toBeInTheDocument();
    expect(region.getByText("Estimate").closest("dl")).toBeTruthy();
    expect(region.getByText("$950")).toBeInTheDocument();
  });
});

describe("main action by viewer", () => {
  it("is Bid for a signed-in viewer on an open lot, never for an in-room lot", () => {
    expect(quickLookMainAction(baseVm, signedIn, OPEN)).toMatchObject({
      kind: "bid",
      label: "Bid",
      href: "/lot/blue-horizon#lot-bid-entry",
    });
    expect(quickLookMainAction({ ...baseVm, inRoom: true }, signedIn, OPEN)).toBeNull();
    expect(quickLookMainAction({ ...baseVm, inRoom: true }, signedOut, OPEN)).toBeNull();
  });

  it("is Sign in to bid when signed out", () => {
    expect(quickLookMainAction(baseVm, signedOut, OPEN)).toEqual({
      kind: "sign_in",
      label: "Sign in to bid",
    });
  });

  it("is Register to bid or Leave a bid before the lot opens, as on the card", () => {
    const scheduled = { ...baseVm, status: "scheduled" as const };
    const bidSale = { status: "active" as const, deliveryMode: "online" as const };
    expect(
      quickLookMainAction(
        scheduled,
        {
          ...signedIn,
          bidSale,
          bidViewer: { signedIn: true, register: { href: "/register", label: "Register to bid" } },
        },
        OPEN,
      ),
    ).toMatchObject({ kind: "register", label: "Register to bid" });
    expect(quickLookMainAction(scheduled, { ...signedIn, bidSale }, OPEN)).toMatchObject({
      kind: "leave_bid",
      label: "Leave a bid",
    });
  });

  it("offers nothing on an ended lot or a lot run on ATG", () => {
    expect(quickLookMainAction({ ...baseVm, status: "ended" }, signedIn, OPEN)).toBeNull();
    expect(quickLookMainAction({ ...baseVm, external: true }, signedIn, OPEN)).toBeNull();
  });
});

describe("footer", () => {
  function footer(
    vm: LotQuickLookVM,
    options: LotQuickLookOpenOptions,
    onSignIn = vi.fn(),
    sessionUser: SessionUser | null = null,
  ) {
    render(
      <AuthSessionContext.Provider value={{ user: sessionUser, pending: false, refetch: vi.fn() }}>
        <QuickLookFooter
          vm={vm}
          options={options}
          action={quickLookMainAction(vm, options, quickLookPageView(vm, NOW)?.lifecycle ?? null)}
          onCtaNavigate={vi.fn()}
          onSignInNavigate={onSignIn}
        />
      </AuthSessionContext.Provider>,
    );
    return onSignIn;
  }

  it("pairs Watch and Share on the left of the main action, all 44px kit controls", () => {
    footer(baseVm, signedIn);
    const watch = screen.getByRole("button", { name: "Watch Blue Horizon" });
    const share = screen.getByRole("button", { name: "Share Blue Horizon" });
    const bid = screen.getByRole("link", { name: "Bid" });
    expect(watch.className).toContain("size-lax-control-lg");
    expect(share.className).toContain("size-lax-control-lg");
    expect(bid.className).toContain("h-lax-control-lg");
    expect(watch.parentElement).toBe(share.parentElement);
    expect(watch.compareDocumentPosition(bid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows Sign in to bid, which hands off to sign-in with the lot as next", () => {
    const onSignIn = footer(baseVm, signedOut);
    fireEvent.click(screen.getByRole("button", { name: "Sign in to bid" }));
    expect(onSignIn).toHaveBeenCalledWith("/login?next=%2Flot%2Fblue-horizon");
  });

  it("shows no Bid for an in-room lot", () => {
    footer({ ...baseVm, inRoom: true }, signedIn);
    expect(screen.queryByRole("link", { name: "Bid" })).toBeNull();
    expect(screen.getByRole("button", { name: "Share Blue Horizon" })).toBeInTheDocument();
  });

  it("keeps Watch, and no Bid, on a lot run on ATG that can still be bid on", () => {
    footer({ ...baseVm, external: true }, signedIn);
    expect(screen.getByRole("button", { name: "Watch Blue Horizon" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bid" })).toBeNull();
  });

  it("asks a signed-out visitor to sign in to watch a lot run on ATG", () => {
    footer({ ...baseVm, external: true }, signedOut);
    expect(
      screen.getByRole("button", { name: "Sign in to watch Blue Horizon" }),
    ).toBeInTheDocument();
  });

  it("leaves Watch out once bidding on a lot run on ATG has closed", () => {
    footer({ ...baseVm, external: true, status: "ended" }, signedIn);
    expect(screen.queryByRole("button", { name: /watch/i })).toBeNull();
  });

  it("gives staff no Watch on a lot run on ATG", () => {
    footer({ ...baseVm, external: true }, signedIn, vi.fn(), { role: "staff" } as SessionUser);
    expect(screen.queryByRole("button", { name: /watch/i })).toBeNull();
  });

  it("keeps Watch for a client whose opener offers no Bid, as on a sale run on ATG", () => {
    footer({ ...baseVm, external: true }, { ...signedIn, bidOffered: false });
    expect(screen.getByRole("button", { name: "Watch Blue Horizon" })).toBeInTheDocument();
  });
});

describe("back label", () => {
  it("says Back to results only when the opener is a results list", () => {
    expect(quickLookBackLabel({ fromResults: true })).toBe("Back to results");
    expect(quickLookBackLabel({})).toBe("Back");
  });

  it("is set by the search results card", () => {
    const viewer = {
      isAuthenticated: false,
      watchedLotIds: [],
      loginNextPath: "/search",
      canParticipate: true,
    };
    const searchCard = catalogLotCardExtras(
      {
        id: "lot-1",
        title: "Blue Horizon",
        images: [],
        imageAlts: [],
        marketingDetails: {},
      } as never,
      viewer,
    ).quickLook as ReactElement<{ options: LotQuickLookOpenOptions }>;
    expect(quickLookBackLabel(searchCard.props.options)).toBe("Back to results");
  });
});

describe("header row and premium line", () => {
  it("puts the eyebrow, Back and View lot on one row, and words the terms link as the shared name", () => {
    const onClose = vi.fn();
    render(
      <QuickLookMetaPanel
        vm={{ ...baseVm, buyersPremiumHint: "Buyer's premium: 25% on the hammer" }}
        view={quickLookPageView(baseVm, NOW)}
        enriching={false}
        deckDirection={null}
        contextLabel="More from this sale"
        contextId="ctx"
        statusId="status"
        deckIndex={0}
        deckLength={1}
        onClose={onClose}
        headerAction={<a href="/lot/blue-horizon">View lot</a>}
        onCtaNavigate={vi.fn()}
        onDeckPrev={vi.fn()}
        onDeckNext={vi.fn()}
      />,
    );
    const back = screen.getByRole("button", { name: "Back" });
    const row = back.parentElement?.parentElement;
    expect(row?.contains(screen.getByText("More from this sale"))).toBe(true);
    expect(row?.contains(screen.getByRole("link", { name: "View lot" }))).toBe(true);
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    const premium = screen.getByText(/Buyer's premium: 25% on the hammer\./);
    expect(within(premium).getByText("Terms")).toBeInTheDocument();
    expect(within(premium).queryByText("Conditions of Sale")).toBeNull();
  });
});
