import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LOT_CARD_MEDIA_FRAMES, type LotCardMediaFrame } from "./lot-card-media-frame.js";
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

  it("keeps a feature card with four pictures four columns wide, with no empty fifth column", () => {
    const four = render(<LotPreviewStrip variant="feature" items={items(4)} />);
    expect(four.container.firstElementChild?.className).toContain("grid-cols-4");
    expect(four.container.firstElementChild?.className).not.toContain("md:grid-cols-5");
    cleanup();
    const five = render(<LotPreviewStrip variant="feature" items={items(5)} />);
    expect(five.container.firstElementChild?.className).toContain("md:grid-cols-5");
  });

  it("takes its ground and inset from the lot card frame, so a change to the frame reaches it", () => {
    const frames: Record<"wall", LotCardMediaFrame> = LOT_CARD_MEDIA_FRAMES;
    const original = frames.wall;
    frames.wall = { ...original, inset: "p-[3%]", ground: "studio" };
    try {
      const { container } = render(<LotPreviewStrip variant="row" items={items(4)} />);
      const thumb = container.querySelector("[data-lot-preview-thumb]") as HTMLElement;
      expect(thumb.className).toContain("marketing-studio-ground");
      expect(thumb.className).not.toContain("marketing-work-mat");
      expect(thumb.innerHTML).toContain("p-[3%]");
      expect(thumb.innerHTML).not.toContain("p-[7%]");
    } finally {
      frames.wall = original;
    }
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

  it("renders an unlinked strip as bare grid items, with no wrapper around a tile", () => {
    const { container } = render(<LotPreviewStrip variant="feature" items={items(5)} />);
    const strip = container.firstElementChild as HTMLElement;
    expect(strip.className).toBe("m-0 grid gap-[6px] grid-cols-4 md:grid-cols-5");
    expect(strip.getAttribute("aria-hidden")).toBe("true");
    const children = [...strip.children];
    expect(children).toHaveLength(5);
    for (const child of children) expect(child).toHaveAttribute("data-lot-preview-thumb");
    expect(children[4]?.className).toContain("hidden md:block");
    expect(strip.querySelector("a")).toBeNull();
    expect(strip.querySelector(".z-10")).toBeNull();
  });

  it("leaves the +N tile of an unlinked row strip as it was, with no aria-hidden of its own", () => {
    const { container } = render(<LotPreviewStrip variant="row" items={items(4)} moreCount={3} />);
    const more = container.querySelector("[data-lot-preview-more]") as HTMLElement;
    expect(more.hasAttribute("aria-hidden")).toBe(false);
    expect(more.parentElement).toBe(container.firstElementChild);
  });

  it("makes a tile its own link, and no longer hides the strip, when given a Link", () => {
    const Link = ({
      href,
      children,
      ...rest
    }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
      <a href={href} {...rest}>
        {children}
      </a>
    );
    const linked = items(4).map((item) => ({
      ...item,
      link: { href: `/lot/${item.id}`, label: `Lot ${item.id}` },
    }));
    const { container, getAllByRole } = render(
      <LotPreviewStrip variant="row" items={linked} Link={Link} />,
    );
    expect(container.firstElementChild).not.toHaveAttribute("aria-hidden");
    expect(getAllByRole("link").map((a) => a.getAttribute("aria-label"))).toEqual([
      "Lot l0",
      "Lot l1",
      "Lot l2",
      "Lot l3",
    ]);
  });
});
