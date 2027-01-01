import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WatchingView } from "./watching-view";

vi.mock("@/lib/watching/clear-ended.actions", () => ({
  clearEndedWatchedLotsAction: vi.fn(),
  restoreWatchedLotsAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/watching",
  useSearchParams: () => new URLSearchParams(),
}));

const row = (over: Record<string, unknown>) =>
  ({
    lotId: "l1",
    title: "Harbour at Dusk",
    href: "/lot/l1",
    lotLabel: "Lot 12",
    saleTitle: "Sale",
    moment: "closing on the partner",
    reminder: null,
    ended: false,
    closesAt: 1,
    watchedAt: 1,
    startsAt: 0,
    image: null,
    displayStyle: "document",
    figure: { value: "£500", label: "starting bid" },
    standing: { label: "Closing now", tone: "neutral", shape: "dot" },
    partnerLink: { label: "Bid there", href: "https://auctions.lax.bid/auctions/1" },
    biddingElsewhere: true,
    ...over,
  }) as never;

function show(lot: never) {
  return render(
    <WatchingView
      lots={[lot]}
      artists={[]}
      searches={[]}
      reach={null}
      emailAccess="ok"
      organisation={null}
    />,
  );
}

describe("Watching: a lot bid on at a partner", () => {
  it("links to the partner in the same tab, naming the lot", () => {
    show(row({}));
    const link = screen.getByRole("link", { name: "Bid there, Harbour at Dusk" });
    expect(link.getAttribute("href")).toBe("https://auctions.lax.bid/auctions/1");
    expect(link.getAttribute("target")).toBeNull();
  });

  it("does not open a lot whose page is gone", async () => {
    show(row({ href: null, partnerLink: null, ended: true }));
    expect(screen.queryByRole("link", { name: "Harbour at Dusk" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More for Harbour at Dusk" }));
    expect(screen.queryByRole("menuitem", { name: "View lot" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Stop watching" })).toBeTruthy();
  });
});
