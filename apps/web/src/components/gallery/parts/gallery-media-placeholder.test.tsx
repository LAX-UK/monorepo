import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  GALLERY_MEDIA_PLACEHOLDER_LABEL,
  GalleryMediaPlaceholder,
} from "./gallery-media-placeholder";

describe("GalleryMediaPlaceholder", () => {
  it("renders the shared lot gallery label", () => {
    render(<GalleryMediaPlaceholder variant="inline" />);
    expect(screen.getByText(GALLERY_MEDIA_PLACEHOLDER_LABEL)).toBeInTheDocument();
    expect(GALLERY_MEDIA_PLACEHOLDER_LABEL).toBe("Lot artwork");
  });

  it("uses auto tone for inline variant", () => {
    const { container } = render(<GalleryMediaPlaceholder variant="inline" />);
    expect(container.firstElementChild).toHaveClass("dark:bg-surface-container-low");
  });

  it("uses the fixed dark tone for lightbox variant, whatever the page theme", () => {
    const { container } = render(<GalleryMediaPlaceholder variant="lightbox" />);
    expect(container.firstElementChild).toHaveAttribute("data-lax-scheme", "dark");
    expect(container.firstElementChild).not.toHaveClass("dark:bg-surface-container-low");
  });

  it("draws the shared skeleton when loading", () => {
    const { container } = render(<GalleryMediaPlaceholder variant="inline" loading />);
    expect(container.firstElementChild).toHaveClass("lax-skeleton");
  });
});
