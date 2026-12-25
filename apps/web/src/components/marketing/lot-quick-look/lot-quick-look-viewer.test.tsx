import { lotViewerCaption } from "@/components/artwork-viewer/lot-viewer-caption";
import type { ArtworkViewerBinding } from "@auction/marketing-ui/artwork-viewer";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LotQuickLookViewer } from "./lot-quick-look-viewer";

vi.mock("@auction/marketing-ui/artwork-viewer", async () =>
  (await import("@/test/artwork-viewer-stub")).artworkViewerStub(),
);

const binding = (open: boolean, index = 0): ArtworkViewerBinding => ({
  open: vi.fn(),
  viewerProps: {
    open,
    index,
    onIndexChange: vi.fn(),
    onOpenChange: vi.fn(),
    morphFrom: null,
    returnFocusTo: null,
  },
});

const vm = {
  title: "Blue horizon",
  imageAlt: "Blue horizon",
  imageAlts: ["Blue horizon, front", "Blue horizon, back"],
  medium: "Oil on canvas",
  dimensions: "120 × 90 cm",
};

describe("LotQuickLookViewer", () => {
  it("shows every picture under its own alt text, falling back to the lot's", () => {
    render(
      <LotQuickLookViewer
        vm={{ ...vm, imageAlts: ["Blue horizon, front"] }}
        images={["/a.jpg", "/b.jpg"]}
        viewer={binding(true, 1)}
      />,
    );
    const viewer = screen.getByTestId("artwork-viewer");
    const slides = JSON.parse(viewer.dataset.slides ?? "[]") as { alt: string }[];
    expect(slides.map((slide) => slide.alt)).toEqual(["Blue horizon, front", "Blue horizon"]);
    expect(viewer).toHaveAttribute("data-index", "1");
    expect(viewer).toHaveAttribute("data-open", "true");
  });

  it("captions the work with its medium and size", () => {
    render(<LotQuickLookViewer vm={vm} images={["/a.jpg"]} viewer={binding(false)} />);
    const viewer = screen.getByTestId("artwork-viewer");
    expect(JSON.parse(viewer.dataset.caption ?? "{}")).toEqual({
      title: "Blue horizon",
      medium: "Oil on canvas",
      size: "120 × 90 cm",
    });
    expect(viewer).toHaveAttribute("data-label", "Blue horizon");
  });

  it("names the maker too, the same way the lot page does", () => {
    const lot = {
      title: "Blue horizon",
      artist: "Ada Moreau",
      medium: "Oil on canvas",
      dimensions: "120 x 90 cm",
    };
    render(
      <LotQuickLookViewer vm={{ ...vm, ...lot }} images={["/a.jpg"]} viewer={binding(false)} />,
    );
    const caption = JSON.parse(screen.getByTestId("artwork-viewer").dataset.caption ?? "{}");
    expect(caption).toEqual({
      title: "Blue horizon",
      artist: "Ada Moreau",
      medium: "Oil on canvas",
      size: "120 × 90 cm",
    });
    expect(caption).toEqual(lotViewerCaption(lot));
  });

  it("draws nothing for a lot without pictures", () => {
    render(<LotQuickLookViewer vm={vm} images={[]} viewer={binding(false)} />);
    expect(screen.queryByTestId("artwork-viewer")).toBeNull();
  });
});
