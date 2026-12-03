import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LotQuickLookProvider, watchedLotIdsWithChanges } from "./lot-quick-look-context";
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

afterEach(cleanup);

function vm(id: string, title: string): LotQuickLookVM {
  return {
    id,
    href: `/lot/${id}`,
    title,
    subtitle: "",
    imageUrl: null,
    imageAlt: title,
    status: "active",
    startTime: "2026-01-01T00:00:00.000Z",
    endTime: "2999-01-01T00:00:00.000Z",
  };
}

const deck = [vm("a", "Lot Alpha"), vm("b", "Lot Beta")];

function watchButton(title: string) {
  return within(screen.getByRole("dialog")).getByRole("button", {
    name: new RegExp(`^(Watch|Stop watching) ${title}$`),
  });
}

describe("watch state across the deck", () => {
  it("never carries one lot's saved state to the next, and keeps it when the deck comes back", async () => {
    render(
      <LotQuickLookProvider>
        <LotQuickLookTrigger
          vm={deck[0] as LotQuickLookVM}
          options={{ isAuthenticated: true, watchedLotIds: [], deck, deckIndex: 0 }}
        />
        <LotQuickLookDialog />
      </LotQuickLookProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Quick look at Lot Alpha" }));
    // Opened from a rail, not a results list: closing says Back.
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Back" })).toBeVisible();

    await act(async () => {
      fireEvent.click(watchButton("Lot Alpha"));
    });
    await waitFor(() => expect(watchButton("Lot Alpha")).toHaveAttribute("aria-pressed", "true"));
    expect(watchlist.post).toHaveBeenCalledOnce();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => expect(watchButton("Lot Beta")).toBeInTheDocument());
    expect(watchButton("Lot Beta")).toHaveAttribute("aria-pressed", "false");

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    await waitFor(() => expect(watchButton("Lot Alpha")).toBeInTheDocument());
    expect(watchButton("Lot Alpha")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("watchedLotIdsWithChanges", () => {
  it("adds lots saved and drops lots unsaved since the opener read its list", () => {
    const changes = new Map([
      ["b", true],
      ["a", false],
    ]);
    expect(watchedLotIdsWithChanges(["a", "c"], changes)).toEqual(["c", "b"]);
    const ids = ["a"];
    expect(watchedLotIdsWithChanges(ids, new Map())).toBe(ids);
  });
});
