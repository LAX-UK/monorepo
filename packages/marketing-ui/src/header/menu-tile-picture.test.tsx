import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MenuTilePicture } from "./menu-tile-picture.js";

describe("MenuTilePicture", () => {
  it("fills the frame for a cover, over the placeholder so a failed picture shows the hatch", () => {
    const { container } = render(
      <div>
        <MenuTilePicture fit="cover" src="/img/a.webp" monogram="AB" title="Ann Brown" />
      </div>,
    );
    const picture = container.querySelector("[data-tile-picture]") as HTMLElement;
    expect(picture.dataset.tilePicture).toBe("cover");
    expect(picture).toHaveClass("bg-cover", "absolute", "inset-0");
    expect(picture).toHaveAttribute("aria-hidden", "true");
    expect(picture.style.backgroundImage).toContain("/img/a.webp");
    expect(screen.getByText("AB")).toBeInTheDocument();
    // The hatch comes before the picture so the picture paints over it.
    expect(container.firstElementChild?.firstElementChild).not.toBe(picture);
  });

  it("shows a work whole, on its own, and never as an <img> or a lazy-loaded element", () => {
    const { container } = render(
      <div>
        <MenuTilePicture fit="work" src="/img/w.webp" label="Lot artwork" />
      </div>,
    );
    const picture = container.querySelector("[data-tile-picture]") as HTMLElement;
    expect(picture.dataset.tilePicture).toBe("contain");
    expect(picture).toHaveClass("bg-contain");
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByText("Lot artwork")).toBeNull();
  });

  it("draws the hatched placeholder with its label when there is no picture", () => {
    for (const props of [{ fit: "none" as const }, { fit: "cover" as const, src: null }]) {
      const { container, unmount } = render(
        <div>
          <MenuTilePicture {...props} label="Sale cover" />
        </div>,
      );
      expect(container.querySelector("[data-tile-picture]")).toBeNull();
      expect(screen.getByText("Sale cover")).toBeInTheDocument();
      unmount();
    }
  });

  it("draws initials in place of a label", () => {
    render(<MenuTilePicture fit="none" monogram="JD" title="Jo Doe" />);
    expect(screen.getByText("JD")).toBeInTheDocument();
  });

  it("keeps a cover's focal point in view, and clamps a point outside the frame", () => {
    const { container } = render(
      <div>
        <MenuTilePicture fit="cover" src="/img/a.webp" focal={{ x: 0.25, y: 1.4 }} />
      </div>,
    );
    const picture = container.querySelector("[data-tile-picture]") as HTMLElement;
    expect(picture.style.backgroundPosition).toBe("25% 100%");
  });
});
