import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  LOT_PREVIEW_STRIP_SIZES,
  LotPreviewStrip,
  lotPreviewStripLimit,
} from "./lot-preview-strip.js";

afterEach(cleanup);

const items = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `l${i}`,
    picture: <img src={`/${i}.jpg`} alt="" />,
  }));

describe("LotPreviewStrip", () => {
  it("shows four pictures and a +N tile on a row card", () => {
    const { container } = render(<LotPreviewStrip variant="row" items={items(6)} moreCount={8} />);
    expect(container.querySelectorAll("[data-lot-preview-thumb]")).toHaveLength(4);
    expect(container.querySelector("[data-lot-preview-more]")?.textContent).toBe("+8");
    expect(container.firstElementChild?.className).toContain("grid-cols-5");
  });

  it("shows no tile when the sale has no more lots", () => {
    const { container } = render(<LotPreviewStrip variant="row" items={items(4)} moreCount={0} />);
    expect(container.querySelector("[data-lot-preview-more]")).toBeNull();
    // Five columns even without the tile, so the pictures match a neighbouring card's.
    expect(container.firstElementChild?.className).toContain("grid-cols-5");
  });

  it("shows five on a feature card, the fifth from 768px, and never a tile", () => {
    const { container } = render(
      <LotPreviewStrip variant="feature" items={items(7)} moreCount={9} />,
    );
    const thumbs = container.querySelectorAll("[data-lot-preview-thumb]");
    expect(thumbs).toHaveLength(5);
    expect(thumbs[4]?.className).toContain("hidden md:block");
    expect(thumbs[3]?.className).not.toContain("hidden md:block");
    expect(container.querySelector("[data-lot-preview-more]")).toBeNull();
  });

  it("puts each picture whole on a 1:1 mat box with a 6px gap, and is decorative", () => {
    const { container } = render(<LotPreviewStrip variant="row" items={items(4)} />);
    const strip = container.firstElementChild as HTMLElement;
    expect(strip.className).toContain("gap-[6px]");
    expect(strip.getAttribute("aria-hidden")).toBe("true");
    const thumb = container.querySelector("[data-lot-preview-thumb]") as HTMLElement;
    expect(thumb.className).toContain("aspect-square");
    expect(thumb.className).toContain("marketing-work-mat");
    expect(thumb.innerHTML).toContain("object-contain");
  });

  it("renders nothing without pictures", () => {
    const { container } = render(<LotPreviewStrip variant="row" items={[]} moreCount={3} />);
    expect(container.firstChild).toBeNull();
  });

  it("exports the sizes and limits the spec names", () => {
    expect(LOT_PREVIEW_STRIP_SIZES).toBe("(min-width:1024px) 7vw, (min-width:640px) 12vw, 22vw");
    expect(lotPreviewStripLimit("row")).toBe(4);
    expect(lotPreviewStripLimit("feature")).toBe(5);
  });
});
