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
  thumbnail: { src: "/x.jpg" },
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

  it("keeps the words in one polite status region", () => {
    render(<LotRoomStrip strip={STRIP} />);
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Lot 9 is on the block now");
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

  it("draws the picture as decoration, since the words name the lot", () => {
    const { container } = render(<LotRoomStrip strip={STRIP} />);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("alt", "");
  });

  it("is a polite status region of plain blocks, with no paragraph inside an output", () => {
    const { container } = render(<LotRoomStrip strip={STRIP} />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status.tagName).toBe("DIV");
    expect(container.querySelector("output, p")).toBeNull();
  });

  it("is a sunken 8px panel with no border", () => {
    render(<LotRoomStrip strip={STRIP} />);
    const strip = screen.getByTestId("lot-room-strip");
    expect(strip).toHaveClass("rounded-lax-menu", "bg-lax-sunken");
    expect(strip.className).not.toMatch(/\bborder\b/);
  });
});
