import { LotActionArea, type LotActionContext } from "@/components/lot-page/lot-action-area";
import type { LotPageView } from "@/lib/lot-page/build-lot-page-view";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/lot-page/lot-page-viewer-context", () => ({
  useLotPageViewerOptional: () => null,
}));

const context: LotActionContext = {
  bidEntry: <p>Bid entry</p>,
  inRoomEntry: <p>In-room entry</p>,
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
