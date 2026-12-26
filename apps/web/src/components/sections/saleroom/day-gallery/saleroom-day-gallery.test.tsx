import { SaleroomDayGallery } from "@/components/sections/saleroom/saleroom-day-gallery";
import type { DayGalleryVM } from "@/components/sections/saleroom/view-models";
import { toDayMediaSlides } from "@/lib/media/day-media-slides";
import { preloadArtworkViewer, returnedFocusTo } from "@/test/artwork-viewer-stub";
import type { SaleDayMedia } from "@auction/types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const preloadSheet = vi.hoisted(() => vi.fn());

vi.mock("@auction/marketing-ui/artwork-viewer", async () =>
  (await import("@/test/artwork-viewer-stub")).artworkViewerStub(),
);

vi.mock("@/components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.lazy", async () => {
  const actual = await vi.importActual<
    typeof import("@/components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.lazy")
  >("@/components/sections/saleroom/day-gallery/day-gallery-view-all-sheet.lazy");
  preloadSheet.mockImplementation(actual.preloadDayGalleryViewAllSheet);
  return { ...actual, preloadDayGalleryViewAllSheet: preloadSheet };
});

vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ alt, label }: { alt?: string; label?: string }) => (
    <img alt={alt ?? label ?? ""} data-testid="media-image" />
  ),
}));

function imageItem(index: number, caption?: string): SaleDayMedia {
  return {
    mediaType: "image",
    src: `uploads/day-${index}.jpg`,
    alt: `Photo ${index}`,
    ...(caption ? { caption } : {}),
  };
}

function videoItem(index: number): SaleDayMedia {
  return {
    mediaType: "video",
    src: `uploads/clip-${index}.webm`,
    posterSrc: `uploads/poster-${index}.jpg`,
    caption: `Clip ${index}`,
  };
}

function makeVm(items: SaleDayMedia[]): DayGalleryVM {
  // The page builds the slides on the server; the test does the same.
  return {
    saleTitle: "Evening Sale",
    items,
    slides: toDayMediaSlides(items, (i) => `Evening Sale, auction day photo ${i + 1}`),
  };
}

function clickFirstButton(name: string | RegExp) {
  const button = screen.getAllByRole("button", { name })[0];
  if (!button) throw new Error(`Expected button: ${String(name)}`);
  fireEvent.click(button);
}

describe("SaleroomDayGallery", () => {
  it("starts fetching the viewer when a picture is pointed at, before anything is opened", async () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
    );
    expect(preloadArtworkViewer).not.toHaveBeenCalled();
    const thumbnail = screen.getAllByRole("button", { name: "Open photo 2 of 15: Photo 2" })[0];
    if (!thumbnail) throw new Error("Expected a picture");
    fireEvent.pointerEnter(thumbnail);
    await waitFor(() => expect(preloadArtworkViewer).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("artwork-viewer")).toHaveAttribute("data-open", "false");
  });

  it("renders all items inline for small sets without View all", () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 5 }, (_, i) => imageItem(i + 1)))} />,
    );

    expect(screen.getAllByRole("button", { name: /Open photo/i })).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /View all/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /\+.*more/i })).toBeNull();
  });

  it("shows preview, overflow tile, and View all for large sets", () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 30 }, (_, i) => imageItem(i + 1)))} />,
    );

    expect(screen.getAllByRole("button", { name: /Open photo/i })).toHaveLength(11);
    expect(
      screen.getByRole("button", { name: /View all 30 auction day photographs/i }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /View all \(30\)/i })).toBeTruthy();
    expect(screen.getByText("+19")).toBeTruthy();
  });

  it("opens the sheet from View all and opens the viewer from a sheet item", async () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
    );

    clickFirstButton(/View all \(15\)/i);
    // The sheet is fetched when View all is pressed, so it arrives a moment later.
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /Open photo/i })).toHaveLength(15),
    );

    clickFirstButton("Open photo 3 of 15: Photo 3");
    // The viewer is fetched when a picture is opened, so it arrives a moment later.
    expect(await screen.findByTestId("artwork-viewer")).toHaveAttribute("data-index", "2");
  });

  it("opens the viewer directly from an inline preview thumb", async () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
    );

    clickFirstButton("Open photo 1 of 15: Photo 1");
    expect(await screen.findByTestId("artwork-viewer")).toHaveAttribute("data-index", "0");
  });

  it("leaves focus on the picture that opened it", async () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
    );
    expect(screen.getByTestId("artwork-viewer")).toHaveAttribute("data-open", "false");

    const thumbnail = screen.getAllByRole("button", { name: "Open photo 1 of 15: Photo 1" })[0];
    if (!thumbnail) throw new Error("Expected the first picture");
    thumbnail.focus();
    fireEvent.click(thumbnail);
    const viewer = await screen.findByTestId("artwork-viewer");
    expect(viewer).toHaveAttribute("data-open", "true");

    fireEvent.click(screen.getByRole("button", { name: "Close viewer" }));
    // Still mounted, now closed: the closing motion plays and the picture keeps focus.
    expect(screen.getByTestId("artwork-viewer")).toHaveAttribute("data-open", "false");
    expect(document.body.contains(thumbnail)).toBe(true);
    expect(document.activeElement).toBe(thumbnail);
  });

  it("names the pressed thumbnail as the control focus returns to", async () => {
    returnedFocusTo.length = 0;
    render(<SaleroomDayGallery vm={makeVm([imageItem(1), imageItem(2)])} />);
    const thumbnail = screen.getAllByRole("button", { name: /Open photo 2 of 2/ })[0];
    if (!thumbnail) throw new Error("Expected the second picture");
    fireEvent.click(thumbnail);
    await screen.findByTestId("artwork-viewer");
    expect(returnedFocusTo).toEqual([thumbnail]);
  });

  it.each([
    ["View all button", /View all \(15\)/i],
    ["overflow tile", /View all 15 auction day photographs/],
  ] as const)(
    "returns focus to the %s when the viewer opened from the sheet closes",
    async (_, name) => {
      returnedFocusTo.length = 0;
      render(
        <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
      );
      const opener = screen.getAllByRole("button", { name })[0];
      if (!opener) throw new Error("Expected the control that opens the sheet");
      fireEvent.click(opener);
      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: /Open photo/i })).toHaveLength(15),
      );
      clickFirstButton("Open photo 3 of 15: Photo 3");
      await screen.findByTestId("artwork-viewer");
      await waitFor(() => expect(returnedFocusTo).toEqual([opener]));
    },
  );

  it("gives each slide its own caption and keeps the sale's title as the work's", async () => {
    render(
      <SaleroomDayGallery
        vm={makeVm([imageItem(1, "Bidders in the room"), imageItem(2), videoItem(3)])}
      />,
    );
    const viewer = screen.getByTestId("artwork-viewer");
    const slides = JSON.parse(viewer.dataset.slides ?? "[]") as { caption?: string }[];
    expect(slides.map((slide) => slide.caption)).toEqual([
      "Bidders in the room",
      undefined,
      "Clip 3",
    ]);
    expect(JSON.parse(viewer.dataset.caption ?? "{}")).toEqual({ title: "Evening Sale" });
  });

  it("opens the sheet from the overflow tile", async () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
    );

    clickFirstButton(/View all 15 auction day photographs/);
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: /Open photo/i })).toHaveLength(15),
    );
  });

  it.each([
    ["pointed at", fireEvent.pointerEnter],
    ["focused", fireEvent.focus],
  ] as const)(
    "starts fetching the sheet when View all is %s, before it is pressed",
    (_, intent) => {
      render(
        <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
      );
      preloadSheet.mockClear();
      const viewAll = screen.getByRole("button", { name: /View all \(15\)/i });
      expect(preloadSheet).not.toHaveBeenCalled();

      intent(viewAll);

      expect(preloadSheet).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("All auction day media")).toBeNull();
    },
  );

  it("starts fetching the sheet when the overflow tile is pointed at or focused", () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 15 }, (_, i) => imageItem(i + 1)))} />,
    );
    preloadSheet.mockClear();
    const tile = screen.getByRole("button", { name: /View all 15 auction day photographs/ });

    fireEvent.pointerEnter(tile);
    fireEvent.focus(tile);

    expect(preloadSheet).toHaveBeenCalledTimes(2);
  });

  it("renders video play affordance in preview and sheet", async () => {
    const items = [
      ...Array.from({ length: 12 }, (_, i) => imageItem(i + 1)),
      videoItem(13),
      ...Array.from({ length: 2 }, (_, i) => imageItem(i + 14)),
    ];

    render(<SaleroomDayGallery vm={makeVm(items)} />);

    clickFirstButton(/View all \(15\)/i);
    expect(await screen.findByRole("button", { name: /Play video 13 of 15/i })).toBeTruthy();
  });

  it("shows dynamic subtitle with total count for large sets", () => {
    render(
      <SaleroomDayGallery vm={makeVm(Array.from({ length: 30 }, (_, i) => imageItem(i + 1)))} />,
    );

    expect(screen.getByText("30 photographs from the saleroom floor.")).toBeTruthy();
  });
});
