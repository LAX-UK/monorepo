import type { SaleroomDisplayNextLot, SaleroomDisplaySnapshot } from "@auction/types";
/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SaleroomDisplayBoard, SaleroomDisplayOverlay } from "./saleroom-display-board";
import { SaleroomDisplayNextLotCard } from "./saleroom-display-next-lot";
import { SaleroomDisplayPairing } from "./saleroom-display-pairing";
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
    expect(container.querySelector("[data-lax-scheme='display']")).not.toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("shows the same placeholder when the lot picture fails", () => {
    const { container } = renderBoard("/gone.jpg");
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByText("No image")).toBeInTheDocument();
    expect(container.querySelector("[data-lax-scheme='display']")).not.toBeNull();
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

  it("keeps the board and overlays in the display scheme whatever the page theme", () => {
    const board = renderBoard("/lot.jpg");
    expect((board.container.firstElementChild as HTMLElement).dataset.laxScheme).toBe("display");
    board.unmount();

    const overlay = render(
      <SaleroomDisplayOverlay
        overlay={{ kind: "fair_warning" }}
        flash={null}
        betweenLots={false}
        lastHammer={null}
      />,
    );
    expect((overlay.container.firstElementChild as HTMLElement).dataset.laxScheme).toBe("display");
  });

  it("leaves the pairing screen kit buttons on the page theme, as on main", () => {
    const { container } = render(
      <SaleroomDisplayPairing saleId="s1" start={null} phase="idle" onBegin={() => {}} />,
    );
    expect(container.querySelector("[data-lax-scheme]")).toBeNull();
  });

  it("draws the standby QR code on a white tile that does not follow the scheme", () => {
    const { container } = render(
      <SaleroomDisplayStandby
        saleId="s1"
        saleTitle="Sale"
        coverImageUrl={null}
        headline="Between lots"
        subline="Stand by"
      />,
    );
    const tile = container.querySelector("[data-lax-scheme='light']");
    expect(tile).not.toBeNull();
    expect(tile?.querySelector("svg")).not.toBeNull();
  });

  it("paints the canvas and sold overlay from the display tokens, whose values are the colours main painted", () => {
    const { container } = renderBoard("/lot.jpg");
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-lax-display-bg");
    expect(root.className).toContain("text-lax-display-fg");
    expect(root.className).not.toMatch(/lax-canvas|lax-fg/);

    const sold = render(
      <SaleroomDisplayOverlay
        overlay={null}
        flash="sold"
        betweenLots={false}
        lastHammer={{ price: "420", paddleLabel: "Paddle 17" }}
      />,
    );
    const soldClass = (sold.container.firstElementChild as HTMLElement).className;
    expect(soldClass).toContain("bg-lax-display-good-wash");
    expect(soldClass).not.toContain("lax-success-dot");
  });

  it("keeps the compact Up next label at 10px", () => {
    render(<SaleroomDisplayNextLotCard nextLot={nextLot} variant="compact" />);
    expect(screen.getByText("Up next").className).toContain("text-[10px]");
  });
});
