import { LotMedia as LotMediaView } from "@/components/lot-page/lot-media/lot-media";
import { lotViewerCaption } from "@/lib/lot-page/lot-viewer-caption";
import { toImageSlides } from "@/lib/media/image-slides";
import { openedFrom, preloadArtworkViewer, returnedFocusTo } from "@/test/artwork-viewer-stub";
import type { NamedGalleryImage } from "@auction/types";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/media-image", () => ({
  MediaImage: ({ src, alt }: { src: string | null; alt: string }) => (
    <img src={src ?? ""} alt={alt} />
  ),
}));
vi.mock("@/components/ui/media-placeholder", () => ({
  MediaPlaceholder: () => <div data-testid="placeholder" />,
}));
vi.mock("@auction/marketing-ui/artwork-viewer", async () =>
  (await import("@/test/artwork-viewer-stub")).artworkViewerStub(),
);

const images = (count: number): NamedGalleryImage[] =>
  Array.from({ length: count }, (_, i) => ({ src: `/img/${i}.jpg`, alt: `View ${i + 1}` }));

/** The page builds the slides on the server and hands them down; the test does the same. */
function LotMedia(props: Omit<ComponentProps<typeof LotMediaView>, "slides">) {
  return <LotMediaView {...props} slides={toImageSlides(props.images)} />;
}

type StubSlide = { kind: string; src: string; alt: string };
const viewer = () => screen.getByTestId("artwork-viewer");
const slidesOf = () => JSON.parse(viewer().dataset.slides ?? "[]") as StubSlide[];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  openedFrom.length = 0;
  returnedFocusTo.length = 0;
  preloadArtworkViewer.mockClear();
});

const layoutOf = (container: HTMLElement) =>
  container.querySelector("[data-media-layout]")?.getAttribute("data-media-layout");

describe("LotMedia", () => {
  it("shows a wall work as today: one picture with an Images strip", () => {
    const { container } = render(<LotMedia title="Harbour" images={images(3)} />);
    expect(layoutOf(container)).toBe("single");
    expect(screen.getByRole("list", { name: "Images" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /view larger/i })).toBeInTheDocument();
  });

  it("shows an object with a strip of angles", () => {
    const { container } = render(
      <LotMedia title="Bronze" images={images(3)} displayStyle="object" />,
    );
    expect(layoutOf(container)).toBe("angles");
    expect(screen.getByRole("list", { name: "Angles" })).toBeInTheDocument();
  });

  it("shows a product with angles and zoom", () => {
    const { container } = render(
      <LotMedia title="Watch" images={images(3)} displayStyle="product" />,
    );
    expect(layoutOf(container)).toBe("angles-zoom");
    expect(screen.getByRole("list", { name: "Angles" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /zoom in on watch/i })).toBeInTheDocument();
  });

  it("shows the obverse and reverse of a coin side by side", () => {
    const { container } = render(
      <LotMedia title="Sovereign" images={images(2)} displayStyle="product" pairsTwoFaces />,
    );
    expect(layoutOf(container)).toBe("faces");
    expect(screen.getByText("Obverse")).toBeInTheDocument();
    expect(screen.getByText("Reverse")).toBeInTheDocument();
  });

  it("shows a motor car as a swipe gallery with a counter", () => {
    const { container } = render(
      <LotMedia title="Roadster" images={images(5)} displayStyle="showcase" />,
    );
    expect(layoutOf(container)).toBe("swipe");
    expect(screen.getByRole("list", { name: "Roadster, images" })).toBeInTheDocument();
    expect(screen.getByText("1 / 5")).toBeInTheDocument();
  });

  it("shows a book as a spread of two pages with a Pages strip", () => {
    const { container } = render(
      <LotMedia title="First edition" images={images(4)} displayStyle="document" />,
    );
    expect(layoutOf(container)).toBe("spread");
    expect(screen.getAllByRole("button", { name: /zoom in on page/i })).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Pages" })).toBeInTheDocument();
  });

  it("turns the spread when another page is picked", () => {
    render(<LotMedia title="First edition" images={images(4)} displayStyle="document" />);
    fireEvent.click(screen.getByRole("button", { name: "Page 3 of 4" }));
    expect(screen.getByRole("button", { name: "Zoom in on page 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom in on page 4" })).toBeInTheDocument();
  });

  it("opens the viewer at the picture that was zoomed", () => {
    render(<LotMedia title="First edition" images={images(4)} displayStyle="document" />);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in on page 2" }));
    expect(viewer()).toHaveAttribute("data-open", "true");
    expect(viewer()).toHaveAttribute("data-index", "1");
  });

  it("grows from the page that was pressed, not from page one, and returns focus to its button", () => {
    // jsdom has no layout, so give each picture a size: page 1 is the largest on the page.
    const sizes: Record<string, number> = { "View 1": 900, "View 2": 600 };
    vi.spyOn(HTMLImageElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLImageElement,
    ) {
      const side = sizes[this.alt] ?? 64;
      return { width: side, height: side } as DOMRect;
    });
    render(<LotMedia title="First edition" images={images(4)} displayStyle="document" />);
    const pressed = screen.getByRole("button", { name: "Zoom in on page 2" });
    fireEvent.click(pressed);
    expect(openedFrom[0]).toBe(screen.getByAltText("View 2"));
    expect(returnedFocusTo[0]).toBe(pressed);
  });

  it("grows from the picture beside View larger, on the picture on show", () => {
    // jsdom has neither; the gallery scrolls to a picked picture and reads the motion setting.
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    HTMLElement.prototype.scrollTo = vi.fn();
    render(<LotMedia title="Roadster" images={images(5)} displayStyle="showcase" />);
    fireEvent.click(screen.getByRole("button", { name: "Image 3 of 5" }));
    const pressed = screen.getByRole("button", { name: /view larger/i });
    fireEvent.click(pressed);
    expect(openedFrom[0]).toBe(screen.getByAltText("View 3"));
    expect(returnedFocusTo[0]).toBe(pressed);
  });

  it("opens the viewer from View larger at the picture on the page", () => {
    render(<LotMedia title="Harbour" images={images(3)} />);
    fireEvent.click(screen.getByRole("button", { name: /view larger/i }));
    expect(viewer()).toHaveAttribute("data-open", "true");
    expect(viewer()).toHaveAttribute("data-index", "0");
    expect(openedFrom).toHaveLength(1);
  });

  it("hands the viewer every picture with its alt text, and names the work and its maker", () => {
    render(
      <LotMedia
        title="Harbour"
        caption={{ title: "Harbour", artist: "Ada Moreau" }}
        images={images(3)}
      />,
    );
    expect(slidesOf().map((slide) => [slide.kind, slide.src, slide.alt])).toEqual([
      ["image", "/img/0.jpg", "View 1"],
      ["image", "/img/1.jpg", "View 2"],
      ["image", "/img/2.jpg", "View 3"],
    ]);
    expect(JSON.parse(viewer().dataset.caption ?? "{}")).toEqual({
      title: "Harbour",
      artist: "Ada Moreau",
    });
    expect(viewer()).toHaveAttribute("data-label", "Harbour");
  });

  it("captions a watch the way the quick look does, with its medium and size", () => {
    const caption = lotViewerCaption({
      title: "Steel diver's wristwatch",
      medium: "Stainless steel",
      dimensions: "40 mm",
    });
    render(
      <LotMedia
        title="Steel diver's wristwatch"
        caption={caption}
        images={images(2)}
        displayStyle="object"
      />,
    );
    expect(JSON.parse(viewer().dataset.caption ?? "{}")).toEqual({
      title: "Steel diver's wristwatch",
      medium: "Stainless steel",
      size: "40 mm",
    });
  });

  it("leaves the page on the last picture viewed when the viewer moves on", () => {
    render(<LotMedia title="Harbour" images={images(3)} />);
    fireEvent.click(screen.getByRole("button", { name: /view larger/i }));
    fireEvent.click(screen.getByRole("button", { name: "Go to last picture" }));
    fireEvent.click(screen.getByRole("button", { name: "Close viewer" }));
    expect(screen.getByRole("button", { name: "Image 3 of 3" }).getAttribute("aria-current")).toBe(
      "true",
    );
  });

  it("starts loading the viewer when a picture is pointed at, focused or touched", () => {
    const { container } = render(<LotMedia title="Harbour" images={images(3)} />);
    expect(preloadArtworkViewer).not.toHaveBeenCalled();
    const root = container.firstElementChild as HTMLElement;
    fireEvent.pointerEnter(root);
    fireEvent.focus(screen.getByRole("button", { name: /view larger/i }));
    fireEvent.touchStart(root);
    expect(preloadArtworkViewer).toHaveBeenCalledTimes(3);
  });

  it("mounts no viewer for a lot without pictures", () => {
    render(<LotMedia title="Roadster" images={[]} />);
    expect(screen.queryByTestId("artwork-viewer")).toBeNull();
  });

  it("shows the placeholder for a lot without pictures, in any style", () => {
    render(<LotMedia title="Roadster" images={[]} displayStyle="showcase" />);
    expect(screen.getByTestId("placeholder")).toBeInTheDocument();
  });
});
