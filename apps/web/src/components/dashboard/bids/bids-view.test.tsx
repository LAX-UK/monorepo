import { parseBidsListQuery } from "@/lib/bid/bids-list";
import type { MyBidCardVm, MyBidsVm } from "@/lib/bid/my-bids.vm";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/bids",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/dashboard/bid-history-drawer", () => ({ BidHistoryDrawer: () => null }));
vi.mock("./my-bids-live-updates", () => ({ MyBidsLiveUpdates: () => null }));

import { BidsView } from "./bids-view";

const won = { id: "b1", lotId: "l1", title: "Harbour Light", status: "won" } as MyBidCardVm;
const vm: MyBidsVm = {
  cardsByTab: { active: [], won: [won], lost: [] },
  sales: [],
  placers: [],
  liveLots: [],
};

function renderView(offersSales: boolean, pointer?: ReactNode) {
  render(
    <BidsView
      vm={vm}
      registrations={undefined}
      query={parseBidsListQuery({})}
      organisation={null}
      shared={false}
      offersSales={offersSales}
      bidBlockedReason={null}
      userId={null}
      pointer={pointer}
    />,
  );
}

describe("BidsView pointer row", () => {
  const row = <p>pointer row</p>;
  const draw = (query: Record<string, string>, pointer: ReactNode = row) =>
    render(
      <BidsView
        vm={vm}
        registrations={undefined}
        query={parseBidsListQuery(query)}
        organisation={null}
        shared={false}
        offersSales
        bidBlockedReason={null}
        userId={null}
        pointer={pointer}
      />,
    );

  it("is drawn with the Active view's empty state", () => {
    renderView(true, row);
    expect(screen.getByText("pointer row")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No open bids" })).toBeInTheDocument();
  });

  it("is drawn when the filter leaves nothing", () => {
    draw({ q: "zzz", tab: "won" });
    expect(screen.getByText("pointer row")).toBeInTheDocument();
    expect(screen.queryByText("Harbour Light")).not.toBeInTheDocument();
  });

  it("comes before the tabs and the list in the Won view with rows", () => {
    const rowCard = {
      id: "w1",
      lotId: "lot-w1",
      href: null,
      image: null,
      title: "Harbour Light",
      lotLabel: "Lot 1",
      saleId: "s1",
      saleTitle: "Sale s1",
      placedBy: null,
      placementNote: null,
      status: "won",
      statusLabel: "Won",
      figures: [],
      closes: null,
      next: null,
      more: [],
      closesAt: 0,
      amount: 0,
    } as MyBidCardVm;
    render(
      <BidsView
        vm={{ ...vm, cardsByTab: { active: [], won: [rowCard], lost: [] } }}
        registrations={undefined}
        query={parseBidsListQuery({ tab: "won" })}
        organisation={null}
        shared={false}
        offersSales
        bidBlockedReason={null}
        userId={null}
        pointer={row}
      />,
    );
    const rowEl = screen.getByText("pointer row");
    const tabs = screen.getByRole("navigation", { name: "Bids" });
    const bid = screen.getByText("Harbour Light");
    expect(rowEl.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rowEl.compareDocumentPosition(bid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is absent when none is given", () => {
    renderView(true);
    expect(screen.queryByText("pointer row")).not.toBeInTheDocument();
  });
});

describe("BidsView", () => {
  it("keeps Active as the view and points its empty state to the sales", () => {
    renderView(true);
    expect(screen.getByRole("heading", { name: "No open bids" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse upcoming sales" })).toBeInTheDocument();
  });

  it("offers no way to the sales to a member who may not bid", () => {
    renderView(false);
    expect(screen.getByRole("heading", { name: "No open bids" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Browse upcoming sales" })).toBeNull();
  });
});

describe("BidsView, the paddle for one sale", () => {
  const card = (id: string, saleId: string): MyBidCardVm =>
    ({
      id,
      lotId: `lot-${id}`,
      href: null,
      image: null,
      title: `Work ${id}`,
      lotLabel: `Lot ${id}`,
      saleId,
      saleTitle: `Sale ${saleId}`,
      placedBy: null,
      placementNote: null,
      status: "won",
      statusLabel: "Won",
      figures: [],
      closes: null,
      next: null,
      more: [],
      closesAt: 0,
      amount: 0,
    }) as MyBidCardVm;
  const bids: MyBidsVm = {
    cardsByTab: { active: [], won: [card("a", "s1"), card("b", "s2")], lost: [] },
    sales: [
      { id: "s1", title: "Sale s1" },
      { id: "s2", title: "Sale s2" },
    ],
    placers: [],
    liveLots: [],
  };
  const draw = (params: Record<string, string>, over: { shared?: boolean } = {}) =>
    render(
      <BidsView
        vm={bids}
        registrations={undefined}
        query={parseBidsListQuery({ tab: "won", ...params })}
        organisation={null}
        shared={over.shared ?? false}
        offersSales
        bidBlockedReason={null}
        userId={null}
        salePaddle={{ saleId: "s1", paddle: 147 }}
      />,
    );

  it("names the paddle beside the sale it is for, while the list is of that sale", () => {
    draw({ sale: "s1" });
    expect(screen.getAllByText("Paddle 147")).toHaveLength(1);
  });

  it("names no paddle on another sale's rows", () => {
    draw({});
    expect(screen.queryByText("Paddle 147")).not.toBeInTheDocument();
  });

  it("names no paddle once the list is of a different sale", () => {
    draw({ sale: "s2" });
    expect(screen.queryByText("Paddle 147")).not.toBeInTheDocument();
  });

  it("names no paddle on a list shared by several members", () => {
    draw({ sale: "s1" }, { shared: true });
    expect(screen.queryByText("Paddle 147")).not.toBeInTheDocument();
  });
});
