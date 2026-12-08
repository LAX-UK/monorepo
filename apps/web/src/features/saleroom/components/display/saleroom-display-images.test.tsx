/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LotImage } from "./saleroom-display-board";
import { SaleroomDisplayNextLotCard } from "./saleroom-display-next-lot";
import { SaleroomDisplayStandby } from "./saleroom-display-standby";

const nextLot = {
  lotId: "l1",
  lotNumber: 4,
  title: "River study",
  imageUrl: "/river.jpg",
  estimate: null,
} as never;

describe("room display pictures", () => {
  it("shows the dark labelled placeholder for a missing lot picture", () => {
    const { container } = render(<LotImage imageUrl={null} title="River study" />);
    expect(screen.getByRole("img", { name: "No image placeholder" })).toBeInTheDocument();
    expect(screen.getByText("No image")).toBeInTheDocument();
    expect(container.querySelector("[data-lax-scheme='dark']")).not.toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("shows the same placeholder when the lot picture fails", () => {
    const { container } = render(<LotImage imageUrl="/gone.jpg" title="River study" />);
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
