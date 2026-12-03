import { AuthSessionContext, type AuthSessionContextValue } from "@/lib/auth/auth-session-provider";
import type { SessionUser } from "@/lib/data/contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LotQuickLookProvider } from "./lot-quick-look-context";
import { LotQuickLookDialog } from "./lot-quick-look-dialog";
import { LotQuickLookTrigger } from "./lot-quick-look-trigger";
import { quickLookMainAction, withViewerParticipation } from "./quick-look-bid-action";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";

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

const STAFF = { id: "s1", email: "s@lax.test", name: "Staff", role: "staff" } as SessionUser;
const CLIENT = { id: "c1", email: "c@lax.test", name: "Client", role: "client" } as SessionUser;

/** An open online lot as a home, search or rail card hands it over: no viewer read of its own. */
const openLot: LotQuickLookVM = {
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

function openFromGrid(vm: LotQuickLookVM, user: SessionUser | null, pending = false) {
  const session: AuthSessionContextValue = { user, pending, refetch: vi.fn() };
  render(
    <AuthSessionContext.Provider value={session}>
      <LotQuickLookProvider>
        <LotQuickLookTrigger
          vm={vm}
          options={{ isAuthenticated: user != null, watchedLotIds: [] }}
        />
        <LotQuickLookDialog />
      </LotQuickLookProvider>
    </AuthSessionContext.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: `Quick look at ${vm.title}` }));
  return within(screen.getByRole("dialog"));
}

describe("quick look opened from a grid with no viewer read (home, search, rails)", () => {
  it("offers a client Bid on an open online lot", () => {
    expect(openFromGrid(openLot, CLIENT).getByRole("link", { name: "Bid" })).toHaveAttribute(
      "href",
      "/lot/a#lot-bid-entry",
    );
  });

  it("offers staff no Bid, and no other action in its place", () => {
    const dialog = openFromGrid(openLot, STAFF);
    expect(dialog.queryByRole("link", { name: "Bid" })).toBeNull();
    expect(dialog.queryByRole("button", { name: "Sign in to bid" })).toBeNull();
  });

  it("draws no action while the session is being read", () => {
    expect(openFromGrid(openLot, CLIENT, true).queryByRole("link", { name: "Bid" })).toBeNull();
  });

  it("never offers Bid on an in-room lot", () => {
    const dialog = openFromGrid({ ...openLot, inRoom: true }, CLIENT);
    expect(dialog.queryByRole("link", { name: "Bid" })).toBeNull();
  });
});

describe("withViewerParticipation", () => {
  const options: LotQuickLookOpenOptions = { isAuthenticated: true, watchedLotIds: [] };

  it("leaves a viewer who may take part as the opener has them", () => {
    expect(withViewerParticipation(options, true)).toBe(options);
    expect(quickLookMainAction(openLot, options, "live")).toMatchObject({ kind: "bid" });
  });

  it("offers nothing to a viewer who may not, even where the opener offered it", () => {
    const offered = { ...options, bidOffered: true, bidViewer: { signedIn: true, register: null } };
    const staff = withViewerParticipation(offered, false);
    expect(staff.bidOffered).toBe(false);
    expect(quickLookMainAction(openLot, staff, "live")).toBeNull();
  });

  it("holds the viewer pending while the session is read", () => {
    const pending = withViewerParticipation(options, null);
    expect(pending.bidViewer).toBeNull();
    expect(quickLookMainAction(openLot, pending, "live")).toBeNull();
  });
});
