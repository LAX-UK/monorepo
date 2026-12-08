import type { SaleroomDisplayNextLot, SaleroomDisplaySnapshot } from "@auction/types";
/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaleroomDisplayBoard } from "./saleroom-display-board";
import { SaleroomDisplayNextLotCard } from "./saleroom-display-next-lot";
import { SaleroomDisplayStandby } from "./saleroom-display-standby";

const nextLot: SaleroomDisplayNextLot = {
  lotNumber: 4,
  title: "River study",
  imageUrl: "/river.jpg",
  estimate: null,
};

function renderBoard(imageUrl: string | null) {
  const snapshot: SaleroomDisplaySnapshot = {
    saleId: "s1",
    saleTitle: "Sale",
    sessionStatus: "live",
    currentLotId: "l1",
    currentLot: {
      id: "l1",
      lotNumber: 1,
      title: "River study",
      imageUrl,
      currentPrice: "100",
      bidCount: 0,
      leaderPaddleNumber: null,
      estimate: null,
      minBidIncrement: "10",
    },
    nextLot: null,
    saleProgress: null,
    saleCoverImageUrl: null,
    sessionStartedAt: null,
    overlay: null,
  };
  return render(
    <SaleroomDisplayBoard
      snapshot={snapshot}
      connectionStatus="connected"
      recentBids={[]}
      priceFlash={false}
      leaderLabel={null}
      nextRequiredBid={null}
      nextRequiredBidCurrency="GBP"
    />,
  );
}

describe("room display pictures", () => {
  it("shows the dark labelled placeholder for a missing lot picture", () => {
    const { container } = renderBoard(null);
    expect(screen.getByRole("img", { name: "No image placeholder" })).toBeInTheDocument();
    expect(screen.getByText("No image")).toBeInTheDocument();
    expect(container.querySelector("[data-lax-scheme='dark']")).not.toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("shows the same placeholder when the lot picture fails", () => {
    const { container } = renderBoard("/gone.jpg");
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByText("No image")).toBeInTheDocument();
    expect(container.querySelector("[data-lax-scheme='dark']")).not.toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("shows the dark placeholder in the up-next card when the picture is missing or fails", () => {
    const missing = render(<SaleroomDisplayNextLotCard nextLot={{ ...nextLot, imageUrl: null }} />);
    expect(missing.container.querySelector("[data-lax-scheme='dark']")).not.toBeNull();
    expect(missing.container.querySelector("img[src]")).toBeNull();
    missing.unmount();

    const { container } = render(<SaleroomDisplayNextLotCard nextLot={nextLot} />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("[data-lax-scheme='dark']")).not.toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("drops the blurred standby background when the cover fails", () => {
    const { container } = render(
      <SaleroomDisplayStandby
        saleId="s1"
        saleTitle="Sale"
        coverImageUrl="/cover.jpg"
        headline="Between lots"
        subline="Stand by"
      />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Between lots")).toBeInTheDocument();
  });
});
