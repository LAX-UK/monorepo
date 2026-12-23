import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import { AuthSessionContext, type AuthSessionContextValue } from "@/lib/auth/auth-session-provider";
import type { SessionUser } from "@/lib/data/contracts";
import { WatchlistStoreProvider } from "@/lib/watchlist/watchlist-store-context";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LotQuickLookProvider } from "./lot-quick-look-context";
import { LotQuickLookDialog } from "./lot-quick-look-dialog";
import { LotQuickLookTrigger } from "./lot-quick-look-trigger";
import type { LotQuickLookVM } from "./types";

const watchlist = vi.hoisted(() => ({
  post: vi.fn(async () => ({ ok: true })),
  remove: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/data/http/hc-browser", () => ({
  browserApiBase: () => "/api",
  browserFetch: watchlist.remove,
  getBrowserHc: () => ({ users: { me: { watchlist: { $post: watchlist.post } } } }),
}));
vi.mock("@/lib/analytics/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/analytics/events")>()),
  trackAddToWishlist: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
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
vi.mock("./fetch-lot-quick-look-enrichment.client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fetch-lot-quick-look-enrichment.client")>()),
  fetchLotQuickLookEnrichment: vi.fn().mockResolvedValue(null),
}));
vi.mock("./lot-quick-look-lightbox", () => ({ LotQuickLookLightbox: () => null }));
vi.mock("./lot-quick-look-analytics", () => ({
  emitQuickLookOpen: vi.fn(),
  emitQuickLookDeckNav: vi.fn(),
  emitQuickLookCta: vi.fn(),
}));
vi.mock("./lot-quick-look-dialog.lazy", () => ({ preloadLotQuickLookDialog: vi.fn() }));
vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ alt }: { alt?: string }) => <div aria-label={alt} />,
}));
vi.mock("@/components/ui/overlay-tone-context", () => ({
  useOverlayTone: () => ({ tone: "light", kind: "frosted" }),
  useOverlayToneContext: () => null,
}));

beforeEach(() => {
  watchlist.post.mockReset().mockResolvedValue({ ok: true });
  watchlist.remove.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  // A quick look left open keeps its history entry; the next test starts from a clean one.
  window.history.replaceState(null, "");
});

const lot: LotQuickLookVM = {
  id: "a",
  href: "/lot/a",
  title: "Lot Alpha",
  subtitle: "",
  imageUrl: null,
  imageAlt: "Lot Alpha",
  status: "active",
  startTime: "2026-01-01T00:00:00.000Z",
  endTime: "2999-01-01T00:00:00.000Z",
};

function session(user: Pick<SessionUser, "id"> | null): AuthSessionContextValue {
  return { user: user as SessionUser | null, pending: false, refetch: vi.fn() };
}

/** A page as the marketing layout mounts it: two cards' hearts for one lot and the quick look. */
function Page({
  watchedLotIds = [],
  auth = session({ id: "u1" }),
}: { watchedLotIds?: string[]; auth?: AuthSessionContextValue }) {
  const heart = (testId: string) => (
    <span data-testid={testId}>
      <MarketingWatchlistHeart
        lotId={lot.id}
        lotTitle={lot.title}
        initialWatching={watchedLotIds.includes(lot.id)}
        isAuthenticated
        loginNextPath="/"
      />
    </span>
  );
  return (
    <AuthSessionContext.Provider value={auth}>
      <WatchlistStoreProvider>
        <LotQuickLookProvider>
          {heart("card-1")}
          {heart("card-2")}
          <LotQuickLookTrigger vm={lot} options={{ isAuthenticated: true, watchedLotIds }} />
          <LotQuickLookDialog />
        </LotQuickLookProvider>
      </WatchlistStoreProvider>
    </AuthSessionContext.Provider>
  );
}

/** A card's heart; an open quick look hides the page behind it from assistive technology. */
function cardHeart(testId: string) {
  return within(screen.getByTestId(testId)).getByRole("button", { hidden: true });
}

function quickLookWatch() {
  return within(screen.getByRole("dialog")).getByRole("button", {
    name: /^(Watch|Stop watching) Lot Alpha$/,
  });
}

function openQuickLook() {
  fireEvent.click(screen.getByRole("button", { name: "Quick look at Lot Alpha" }));
}

function closeQuickLook() {
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Back" }));
}

describe("one watch state for the visit", () => {
  it("presses the card heart once the lot is watched from the quick look", async () => {
    render(<Page />);
    openQuickLook();
    await act(async () => {
      fireEvent.click(quickLookWatch());
    });
    await waitFor(() => expect(quickLookWatch()).toHaveAttribute("aria-pressed", "true"));
    expect(cardHeart("card-1")).toHaveAttribute("aria-pressed", "true");
    expect(watchlist.post).toHaveBeenCalledOnce();
  });

  it("shows the quick look not watched after the card heart unwatched it", async () => {
    render(<Page />);
    openQuickLook();
    await act(async () => {
      fireEvent.click(quickLookWatch());
    });
    await waitFor(() => expect(quickLookWatch()).toHaveAttribute("aria-pressed", "true"));
    closeQuickLook();

    await act(async () => {
      fireEvent.click(cardHeart("card-1"));
    });
    await waitFor(() => expect(cardHeart("card-1")).toHaveAttribute("aria-pressed", "false"));
    expect(watchlist.remove).toHaveBeenCalledOnce();

    openQuickLook();
    expect(quickLookWatch()).toHaveAttribute("aria-pressed", "false");
    expect(quickLookWatch()).toHaveAccessibleName("Watch Lot Alpha");
  });

  it("rolls every control back when the save fails, and says so where it was asked", async () => {
    watchlist.post.mockResolvedValue({ ok: false });
    render(<Page />);
    openQuickLook();
    await act(async () => {
      fireEvent.click(quickLookWatch());
    });
    await waitFor(() =>
      expect(within(screen.getByRole("dialog")).getByText(/couldn’t change Watching/)).toBeTruthy(),
    );
    expect(quickLookWatch()).toHaveAttribute("aria-pressed", "false");
    expect(cardHeart("card-1")).toHaveAttribute("aria-pressed", "false");
    expect(cardHeart("card-2")).toHaveAttribute("aria-pressed", "false");
    expect(within(screen.getByTestId("card-1")).queryByText(/couldn’t/)).toBeNull();
  });

  it("keeps two hearts for the same lot in step, and both wait while one saves", async () => {
    let answer: (value: { ok: boolean }) => void = () => {};
    watchlist.post.mockImplementation(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          answer = resolve;
        }),
    );
    render(<Page />);
    fireEvent.click(cardHeart("card-1"));
    expect(cardHeart("card-1")).toHaveAttribute("aria-pressed", "true");
    expect(cardHeart("card-2")).toHaveAttribute("aria-pressed", "true");
    expect(cardHeart("card-2")).toBeDisabled();
    await act(async () => answer({ ok: true }));
    expect(cardHeart("card-2")).toBeEnabled();
    expect(cardHeart("card-2")).toHaveAttribute("aria-pressed", "true");
    expect(watchlist.post).toHaveBeenCalledOnce();
  });

  it("starts afresh for another person, so one person's saves never show for the next", async () => {
    const { rerender } = render(<Page />);
    await act(async () => {
      fireEvent.click(cardHeart("card-1"));
    });
    await waitFor(() => expect(cardHeart("card-1")).toHaveAttribute("aria-pressed", "true"));

    rerender(<Page auth={session(null)} />);
    rerender(<Page auth={session({ id: "u2" })} />);
    expect(cardHeart("card-1")).toHaveAttribute("aria-pressed", "false");
    expect(cardHeart("card-2")).toHaveAttribute("aria-pressed", "false");
  });
});
