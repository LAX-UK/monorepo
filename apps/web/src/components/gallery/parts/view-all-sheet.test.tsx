import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ViewAllSheet } from "./view-all-sheet";

vi.mock("@/components/gallery/context/gallery-context", () => ({
  useGalleryContext: () => ({
    title: "A lot",
    images: [
      { src: "a", alt: "a" },
      { src: "b", alt: "b" },
    ],
    index: 0,
    setIndex: vi.fn(),
    viewAllOpen: true,
    setViewAllOpen: vi.fn(),
    setLightboxOpen: vi.fn(),
  }),
}));

vi.mock("@/components/ui/media-image", () => ({ MediaImage: () => null }));

describe("ViewAllSheet", () => {
  it("keeps the thumbnails square instead of taking the kit control height", () => {
    render(<ViewAllSheet />);
    const thumb = screen.getByRole("button", { name: "Show image 1 of 2" });
    expect(thumb).toHaveClass("aspect-square", "h-auto", "w-full");
  });

  it("is a dialog named 'All images' with its count, and a Close button", () => {
    render(<ViewAllSheet />);
    const dialog = screen.getByRole("dialog", { name: "All images" });
    expect(dialog).toHaveAccessibleDescription("2 images for A lot");
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });
});
