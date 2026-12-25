/** @vitest-environment jsdom */
import { ArtworkGallery } from "@/components/artwork/artwork-gallery.client";
import type { ArtworkGalleryVm } from "@/lib/artwork/artwork-product-page.vm";
import { presentArtworkScale } from "@/lib/presenters/artwork-scale.presenter";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ImgHTMLAttributes } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    ...props
  }: ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; priority?: boolean }) => (
    // biome-ignore lint/a11y/useAltText: alt is passed through from props
    <img {...props} />
  ),
}));

const gallery: ArtworkGalleryVm = {
  alt: "Warm Basket by Emmett King",
  images: [
    { url: "/front.webp", alt: "Front" },
    { url: "/side.webp", alt: "Side" },
    { url: "/back.webp", alt: "Back" },
  ],
  scale: presentArtworkScale({ title: "Warm Basket", heightCm: 50, widthCm: 40 }),
};

async function openViewer() {
  const opener = screen.getByRole("button", { name: "View larger" });
  opener.focus();
  fireEvent.click(opener);
  const dialog = await screen.findByRole("dialog", {}, { timeout: 3000 });
  return { opener, dialog };
}

describe("ArtworkGallery with the shared viewer", () => {
  afterEach(cleanup);

  it("opens the viewer named for the work, and returns focus to the button on Escape", async () => {
    render(<ArtworkGallery title="Warm Basket" gallery={gallery} />);
    const { opener, dialog } = await openViewer();
    expect(
      dialog.getAttribute("aria-label") ?? dialog.getAttribute("aria-labelledby"),
    ).toBeTruthy();
    expect(screen.getByText("Warm Basket, images")).toBeTruthy();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("opens at the photograph the page is showing", async () => {
    render(<ArtworkGallery title="Warm Basket" gallery={gallery} />);
    fireEvent.click(screen.getByRole("button", { name: "Next image" }));
    await openViewer();
    expect(screen.getByRole("region", { name: "Image 2 of 3" })).toBeTruthy();
  });

  it("moves the page to the photograph last viewed when the viewer changes picture", async () => {
    render(<ArtworkGallery title="Warm Basket" gallery={gallery} />);
    const { dialog } = await openViewer();
    const stage = screen.getByRole("region", { name: "Image 1 of 3" });

    fireEvent.keyDown(stage, { key: "ArrowRight" });
    await screen.findByRole("region", { name: "Image 2 of 3" });

    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      screen.getAllByRole("button", { name: "Detail view 1" })[0]?.getAttribute("aria-current"),
    ).toBe("true");
  });

  it("zooms from the viewer's Zoom in button, which then reads Fit to screen", async () => {
    render(<ArtworkGallery title="Warm Basket" gallery={gallery} />);
    const { dialog } = await openViewer();
    for (const image of within(dialog).getAllByRole("img")) fireEvent.load(image);
    fireEvent.click(screen.getAllByRole("button", { name: "Zoom in" })[0] as HTMLElement);
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Fit to screen" }).length).toBeGreaterThan(0),
    );
  });

  it("offers no viewer for the to-scale view, which stays on the page", () => {
    render(<ArtworkGallery title="Warm Basket" gallery={gallery} />);
    fireEvent.click(screen.getByRole("button", { name: "To scale" }));
    expect(screen.queryByRole("button", { name: "View larger" })).toBeNull();
  });
});
