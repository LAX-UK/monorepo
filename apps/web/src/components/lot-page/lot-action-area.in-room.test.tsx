import { LotActionArea, type LotActionContext } from "@/components/lot-page/lot-action-area";
import { type LotPageView, buildLotPageView } from "@/lib/lot-page/build-lot-page-view";
import { LOT_ACTION_SURFACE } from "@/lib/lot-page/lot-action-surface";
import { NO_LOT_VIEWER } from "@/lib/lot-page/lot-viewer";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/lot-page/lot-page-viewer-context", () => ({
  useLotPageViewerOptional: () => null,
}));

const context: LotActionContext = {
  bidEntry: <p>Bid entry</p>,
  inRoomEntry: <p>In-room entry</p>,
  otherWays: null,
  salePaddle: null,
  lotId: "lot-1",
  artist: null,
  signedIn: true,
  lotPath: "/lot/x/lot-1",
  saleHref: "/sale/x",
  saleLabel: "Back to the sale",
};
const view = {} as LotPageView;

describe("LotActionArea surfaces", () => {
  it("an in-room lot draws the in-room entry and no bid entry", () => {
    render(<LotActionArea surface="in_room_entry" context={context} view={view} />);
    expect(screen.getByText("In-room entry")).toBeInTheDocument();
    expect(screen.queryByText("Bid entry")).not.toBeInTheDocument();
  });

  it("an online or hybrid lot still draws the bid entry and no in-room entry", () => {
    render(<LotActionArea surface="bid_entry" context={context} view={view} />);
    expect(screen.getByText("Bid entry")).toBeInTheDocument();
    expect(screen.queryByText("In-room entry")).not.toBeInTheDocument();
  });
});

describe("the bidder's paddle under the bid area", () => {
  it("is drawn under the bid entry on an online or hybrid lot", () => {
    render(
      <LotActionArea
        surface="bid_entry"
        context={{ ...context, salePaddle: <p>Your paddle for this sale: 147</p> }}
        view={view}
      />,
    );
    expect(screen.getByText("Bid entry")).toBeInTheDocument();
    expect(screen.getByText("Your paddle for this sale: 147")).toBeInTheDocument();
  });

  it("is not drawn in an in-room lot's entry, which has its own paddle line", () => {
    render(
      <LotActionArea
        surface="in_room_entry"
        context={{ ...context, salePaddle: <p>Your paddle for this sale: 147</p> }}
        view={view}
      />,
    );
    expect(screen.queryByText(/for this sale/)).not.toBeInTheDocument();
  });
});

describe("the surface chosen for each kind of sale", () => {
  const base = {
    now: new Date("2026-12-02T12:00:00Z"),
    msLeft: 3_600_000,
    startsAt: "2026-12-02T13:00:00Z",
    endsAt: "2026-12-02T14:00:00Z",
    amounts: { starting: "4200.00", current: "4200.00", hammer: null, soldForWithPremium: null },
    estimate: { low: "6000", high: "9000" },
    bidCount: 0,
    reserve: "none" as const,
    nextBid: null,
    extendedByMs: null,
    saleroom: null,
    signedIn: true,
    viewer: { ...NO_LOT_VIEWER, registration: "approved" as const },
  };

  it.each(["scheduled", "live"] as const)(
    "an online or hybrid %s lot renders the bid entry, never the in-room entry",
    (lifecycle) => {
      const online = buildLotPageView({ ...base, lifecycle });
      const surface = LOT_ACTION_SURFACE[online.action];
      expect(surface).toBe("bid_entry");
      render(<LotActionArea surface={surface} context={context} view={online} />);
      expect(screen.getByText("Bid entry")).toBeInTheDocument();
      expect(screen.queryByText("In-room entry")).not.toBeInTheDocument();
    },
  );

  it("only an in-room lot renders the in-room entry", () => {
    const room = buildLotPageView({ ...base, lifecycle: "inRoomUpcoming" });
    const surface = LOT_ACTION_SURFACE[room.action];
    expect(surface).toBe("in_room_entry");
    render(<LotActionArea surface={surface} context={context} view={room} />);
    expect(screen.getByText("In-room entry")).toBeInTheDocument();
    expect(screen.queryByText("Bid entry")).not.toBeInTheDocument();
  });
});

describe("a hybrid lot's other ways to bid", () => {
  it("sit under the bid entry, which stays the main action", () => {
    render(
      <LotActionArea
        surface="bid_entry"
        context={{ ...context, otherWays: <p>Other ways</p> }}
        view={view}
      />,
    );
    const bid = screen.getByText("Bid entry");
    const other = screen.getByText("Other ways");
    expect(bid.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("are not drawn for an in-room lot", () => {
    render(
      <LotActionArea
        surface="in_room_entry"
        context={{ ...context, otherWays: <p>Other ways</p> }}
        view={view}
      />,
    );
    expect(screen.queryByText("Other ways")).not.toBeInTheDocument();
  });
});

describe("Enquire about a lot that ended unsold", () => {
  it("links to the contact form with the lot, so the form can say which work it is about", () => {
    render(
      <LotActionArea
        surface="enquire"
        context={{ ...context, lotId: "6f1c1c1e-8a53-4c0a-9d56-0c1f7d6b2a10" }}
        view={view}
      />,
    );
    expect(screen.getByRole("link", { name: "Enquire about this work" })).toHaveAttribute(
      "href",
      "/contact?lot=6f1c1c1e-8a53-4c0a-9d56-0c1f7d6b2a10",
    );
  });
});
