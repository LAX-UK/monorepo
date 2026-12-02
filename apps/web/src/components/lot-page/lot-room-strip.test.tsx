import type { RoomStripView } from "@/lib/lot-page/room-strip";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LotRoomStrip } from "./lot-room-strip";

vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ alt }: { alt: string }) => <img alt={alt} src="/x.jpg" />,
}));

const STRIP: RoomStripView = {
  onBlock: false,
  lotsAway: 3,
  headline: "Lot 9 is on the block now",
  detail: "This lot is 3 lots away",
  orderOfSaleHref: "/sales/winter",
  watchHref: "#sale-stream",
  thumbnail: { src: "/x.jpg", alt: "Harbour at dusk" },
};

describe("LotRoomStrip", () => {
  it("says which lot is on the block and how far away this one is", () => {
    render(<LotRoomStrip strip={STRIP} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Lot 9 is on the block nowThis lot is 3 lots away · Order of sale",
    );
    expect(screen.getByRole("link", { name: "Order of sale" })).toHaveAttribute(
      "href",
      "/sales/winter",
    );
  });

  it("offers the stream as a secondary button", () => {
    render(<LotRoomStrip strip={STRIP} />);
    expect(screen.getByRole("link", { name: "Watch the sale" })).toHaveAttribute(
      "href",
      "#sale-stream",
    );
  });

  it("leaves out the button and the picture when there is neither", () => {
    render(<LotRoomStrip strip={{ ...STRIP, watchHref: null, thumbnail: null }} />);
    expect(screen.queryByRole("link", { name: "Watch the sale" })).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("draws the picture of the lot on the block", () => {
    render(<LotRoomStrip strip={STRIP} />);
    expect(screen.getByRole("img", { name: "Harbour at dusk" })).toBeInTheDocument();
  });
});
