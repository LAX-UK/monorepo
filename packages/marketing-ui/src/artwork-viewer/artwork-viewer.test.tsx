import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ArtworkViewer } from "./artwork-viewer.js";
import type { ViewerCaption, ViewerSlide } from "./viewer-types.js";

const CAPTION: ViewerCaption = {
  title: "Evening sky over the Thames",
  artist: "Ada Moreau",
  year: "2019",
  medium: "Oil on canvas",
  size: "120 × 90 cm",
};

const image = (n: number): ViewerSlide => ({
  kind: "image",
  src: `/picture-${n}.jpg`,
  alt: `Picture ${n}`,
  width: 3000,
  height: 2000,
});

const THREE: ViewerSlide[] = [image(1), image(2), image(3)];

type HarnessProps = {
  slides?: ViewerSlide[];
  start?: number;
  onOpenChange?: (open: boolean) => void;
  onIndexChange?: (index: number) => void;
};

function Harness({ slides = THREE, start = 0, onOpenChange, onIndexChange }: HarnessProps) {
  const [open, setOpen] = useState(true);
  const [index, setIndex] = useState(start);
  return (
    <ArtworkViewer
      open={open}
      index={index}
      slides={slides}
      caption={CAPTION}
      label="Evening sky over the Thames"
      onIndexChange={(next) => {
        setIndex(next);
        onIndexChange?.(next);
      }}
      onOpenChange={(next) => {
        setOpen(next);
        onOpenChange?.(next);
      }}
    />
  );
}

const key = (name: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(screen.getByRole("region"), { key: name, ...init });

const regionName = () => screen.getByRole("region").getAttribute("aria-label");

describe("ArtworkViewer name, focus and structure", () => {
  it("is a dialog named after the work, with focus on the labelled stage", () => {
    render(<Harness />);
    expect(
      screen.getByRole("dialog", { name: "Evening sky over the Thames, images" }),
    ).toBeTruthy();
    const stage = screen.getByRole("region", { name: "Image 1 of 3" });
    expect(stage).toHaveFocus();
  });

  it("puts the picture on the page colour, with nothing dimmed, and locks the page scroll", () => {
    render(<Harness />);
    expect(screen.getByRole("dialog").className).toContain("bg-lax-canvas");
    expect(document.querySelector('[data-lax-motion="scrim"]')?.className).not.toContain(
      "bg-lax-scrim",
    );
    // The smooth-scroll engine pauses while the body carries this attribute.
    expect(document.body).toHaveAttribute("data-scroll-locked");
  });

  it("shows the count, caption, arrows and a strip for several pictures", () => {
    render(<Harness />);
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    const caption = document.querySelector("[data-viewer-caption]");
    expect(caption).toHaveTextContent(
      "Evening sky over the Thames, by Ada Moreau, 2019 · Oil on canvas · 120 × 90 cm",
    );
    expect(screen.getByRole("button", { name: "Previous image" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next image" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Images" })).toBeInTheDocument();
  });

  it("with one picture has no count, arrows or strip", () => {
    render(<Harness slides={[image(1)]} />);
    expect(screen.queryByText(/ of /)).toBeNull();
    expect(screen.queryByRole("button", { name: "Previous image" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next image" })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByRole("region", { name: "Evening sky over the Thames" })).toBeInTheDocument();
  });

  it("orders the controls Close, Zoom, wall, Previous, Next, then the strip", () => {
    const withWall: ViewerSlide[] = [
      image(1),
      image(2),
      { kind: "wall", scale: { heightCm: 90, widthCm: 120 }, imageSrc: null },
    ];
    render(<Harness slides={withWall} />);
    const names: string[] = [];
    for (const button of screen.getAllByRole("button")) {
      const name = button.getAttribute("aria-label") ?? button.textContent ?? "";
      if (!names.includes(name)) names.push(name);
    }
    expect(names.slice(0, 5)).toEqual([
      "Close",
      "Zoom in",
      "See it on a wall",
      "Previous image",
      "Next image",
    ]);
    expect(names.slice(5)).toEqual(["Image 1 of 3", "Image 2 of 3", "Image 3 of 3, on a wall"]);
  });

  it("has no Close button of the dialog's own: one Close, last in the layout, first in tab order", () => {
    render(<Harness />);
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(1);
  });
});

describe("keys", () => {
  it("moves between the pictures with the arrows, looping at both ends", () => {
    const onIndexChange = vi.fn();
    render(<Harness onIndexChange={onIndexChange} />);
    key("ArrowLeft");
    expect(onIndexChange).toHaveBeenLastCalledWith(2);
    expect(regionName()).toBe("Image 3 of 3");
    key("ArrowRight");
    expect(onIndexChange).toHaveBeenLastCalledWith(0);
    expect(regionName()).toBe("Image 1 of 3");
    key("ArrowRight");
    expect(regionName()).toBe("Image 2 of 3");
  });

  it("jumps to the first and last picture with Home and End", () => {
    render(<Harness start={1} />);
    key("End");
    expect(regionName()).toBe("Image 3 of 3");
    key("Home");
    expect(regionName()).toBe("Image 1 of 3");
  });

  it("does nothing on up and down while fitted", () => {
    const onIndexChange = vi.fn();
    render(<Harness onIndexChange={onIndexChange} />);
    key("ArrowUp");
    key("ArrowDown");
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("closes on Escape", () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes on Escape even while zoomed", async () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    fireEvent.load(screen.getAllByRole("img")[0] as HTMLElement);
    key("+");
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Fit to screen" })).not.toHaveLength(0),
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("leaves a key with a modifier alone", () => {
    const onIndexChange = vi.fn();
    render(<Harness onIndexChange={onIndexChange} />);
    key("ArrowRight", { ctrlKey: true });
    key("ArrowRight", { metaKey: true });
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("zooms with + and leaves the pictures alone to pan with the arrows", async () => {
    const onIndexChange = vi.fn();
    render(<Harness onIndexChange={onIndexChange} />);
    fireEvent.load(screen.getAllByRole("img")[0] as HTMLElement);
    key("+");
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Fit to screen" })).not.toHaveLength(0),
    );
    key("ArrowRight");
    key("ArrowLeft");
    expect(onIndexChange).not.toHaveBeenCalled();
    key("0");
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Zoom in" })).not.toHaveLength(0),
    );
  });
});

describe("announcements", () => {
  it("announces each change of picture with its place and alt text", () => {
    render(<Harness />);
    const live = screen.getByRole("status");
    expect(live).toHaveTextContent("");
    key("ArrowRight");
    expect(live).toHaveTextContent("Image 2 of 3. Picture 2.");
    key("End");
    expect(live).toHaveTextContent("Image 3 of 3. Picture 3.");
  });

  it("announces zooming in and fitting, but not the reset a new picture brings", async () => {
    render(<Harness />);
    const live = screen.getByRole("status");
    fireEvent.load(screen.getAllByRole("img")[0] as HTMLElement);
    key("+");
    await waitFor(() =>
      expect(live).toHaveTextContent("Zoomed in. Drag or use the arrow keys to look around."),
    );
    key("0");
    await waitFor(() => expect(live).toHaveTextContent("Fitted to screen."));
    key("+");
    await waitFor(() => expect(live).toHaveTextContent("Zoomed in."));
    key("End");
    await waitFor(() => expect(live).toHaveTextContent("Image 3 of 3. Picture 3."));
    expect(screen.getAllByRole("button", { name: "Zoom in" })).not.toHaveLength(0);
  });

  it("is a polite live region", () => {
    render(<Harness />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });
});

describe("the strip", () => {
  it("names each button by its place and marks the one on show", () => {
    render(<Harness start={1} />);
    const strip = screen.getByRole("list", { name: "Images" });
    const buttons = within(strip).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Image 1 of 3",
      "Image 2 of 3",
      "Image 3 of 3",
    ]);
    expect(buttons.map((b) => b.getAttribute("aria-current"))).toEqual([null, "true", null]);
  });

  it("is one tab stop, on the picture shown", () => {
    render(<Harness start={1} />);
    const buttons = within(screen.getByRole("list", { name: "Images" })).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("tabindex"))).toEqual(["-1", "0", "-1"]);
  });

  it("moves focus with the arrows inside it, without changing the picture", () => {
    const onIndexChange = vi.fn();
    render(<Harness start={1} onIndexChange={onIndexChange} />);
    const buttons = within(screen.getByRole("list", { name: "Images" })).getAllByRole("button");
    (buttons[1] as HTMLElement).focus();
    fireEvent.keyDown(buttons[1] as HTMLElement, { key: "ArrowRight" });
    expect(buttons[2]).toHaveFocus();
    fireEvent.keyDown(buttons[2] as HTMLElement, { key: "Home" });
    expect(buttons[0]).toHaveFocus();
    fireEvent.keyDown(buttons[0] as HTMLElement, { key: "End" });
    expect(buttons[2]).toHaveFocus();
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("changes the picture when a thumbnail is pressed", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Image 3 of 3" }));
    expect(regionName()).toBe("Image 3 of 3");
  });
});

describe("zoom button", () => {
  it("is labelled Zoom in, then Fit to screen once zoomed, and waits for the picture", async () => {
    render(<Harness />);
    const zoom = () =>
      screen.getAllByRole("button", { name: /Zoom in|Fit to screen/ })[0] as HTMLElement;
    expect(zoom()).toBeDisabled();
    fireEvent.load(screen.getAllByRole("img")[0] as HTMLElement);
    await waitFor(() => expect(zoom()).not.toBeDisabled());
    fireEvent.click(zoom());
    await waitFor(() => expect(zoom()).toHaveAccessibleName("Fit to screen"));
    fireEvent.click(zoom());
    await waitFor(() => expect(zoom()).toHaveAccessibleName("Zoom in"));
  });

  it("swaps in the original file once zoomed", async () => {
    const withOriginal: ViewerSlide[] = [
      { ...(image(1) as object), zoomSrc: "/original-1.jpg" } as ViewerSlide,
    ];
    const { container } = render(<Harness slides={withOriginal} />);
    expect(container.ownerDocument.querySelector("[data-viewer-original]")).toBeNull();
    fireEvent.load(screen.getAllByRole("img")[0] as HTMLElement);
    key("+");
    await waitFor(() =>
      expect(container.ownerDocument.querySelector("[data-viewer-original]")).not.toBeNull(),
    );
  });
});

describe("full screen", () => {
  const setSupport = (value: boolean | undefined) =>
    Object.defineProperty(document, "fullscreenEnabled", { value, configurable: true });

  it("is offered only where the browser allows it, and is a button on the top row", () => {
    setSupport(true);
    const { unmount } = render(<Harness />);
    expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
    unmount();
    setSupport(undefined);
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "Full screen" })).toBeNull();
  });

  it("asks the dialog to go full screen", () => {
    setSupport(true);
    const request = vi.fn(() => Promise.resolve());
    render(<Harness />);
    const dialog = screen.getByRole("dialog");
    dialog.requestFullscreen = request;
    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    expect(request).toHaveBeenCalledTimes(1);
    setSupport(undefined);
  });
});

describe("states", () => {
  it("takes the Zoom button away when the picture could not load", () => {
    render(<Harness slides={[image(1)]} />);
    expect(screen.getAllByRole("button", { name: "Zoom in" }).length).toBeGreaterThan(0);
    fireEvent.error(screen.getAllByRole("img")[0] as HTMLElement);
    expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
  });

  it("says so when the picture could not load, and tries again", () => {
    render(<Harness slides={[image(1)]} />);
    fireEvent.error(screen.getAllByRole("img")[0] as HTMLElement);
    expect(screen.getByText("This picture could not load.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByText("This picture could not load.")).toBeNull();
    expect(screen.getAllByRole("img")[0]).toHaveAttribute("src", "/picture-1.jpg");
  });

  it("says so when offline, and tries again when the connection returns", () => {
    render(<Harness slides={[image(1)]} />);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(
      screen.getByText("You're offline. The picture will load when you're back online."),
    ).toBeInTheDocument();
    fireEvent.error(screen.getAllByRole("img")[0] as HTMLElement);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText(/offline/)).toBeNull();
    expect(screen.queryByText("This picture could not load.")).toBeNull();
  });

  it("shows the blurred preview while the picture loads, then drops it", () => {
    const slide: ViewerSlide = {
      ...(image(1) as object),
      blurDataURL: "data:image/png;base64,AAAA",
    } as ViewerSlide;
    const { container } = render(<Harness slides={[slide]} />);
    expect(container.ownerDocument.querySelector('[data-viewer-ground="blur"]')).not.toBeNull();
    fireEvent.load(screen.getAllByRole("img")[0] as HTMLElement);
    expect(container.ownerDocument.querySelector('[data-viewer-ground="blur"]')).toBeNull();
  });

  it("falls back to the plate colour, then to the hatch", () => {
    const plated: ViewerSlide = { ...(image(1) as object), plate: "#445566" } as ViewerSlide;
    const first = render(<Harness slides={[plated]} />);
    expect(first.baseElement.querySelector('[data-viewer-ground="plate"]')).not.toBeNull();
    first.unmount();
    const bare = render(<Harness slides={[image(1)]} />);
    expect(bare.baseElement.querySelector('[data-viewer-ground="hatch"]')).not.toBeNull();
  });

  it("plays a video with native controls, its poster and its caption, and cannot zoom", () => {
    const video: ViewerSlide = {
      kind: "video",
      src: "/film.mp4",
      poster: "/film.jpg",
      caption: "The studio, 2019",
    };
    const { baseElement } = render(<Harness slides={[video]} />);
    const element = baseElement.querySelector("video") as HTMLVideoElement;
    expect(element.controls).toBe(true);
    expect(element).toHaveAttribute("playsinline");
    expect(element).toHaveAttribute("poster", "/film.jpg");
    expect(screen.getAllByText("The studio, 2019")).toHaveLength(1);
    expect(document.querySelector("[data-viewer-caption]")).toHaveTextContent("The studio, 2019");
    expect(document.querySelector("figcaption")).toBeNull();
    expect(screen.queryByRole("button", { name: /Zoom in|Fit to screen/ })).toBeNull();
  });

  it("shows a picture's own caption in place of the work's, one at a time", () => {
    const slides: ViewerSlide[] = [
      { kind: "image", src: "/a.jpg", alt: "A", caption: "Lot 12 on the rostrum" },
      image(2),
    ];
    render(<Harness slides={slides} />);
    const line = () => document.querySelector("[data-viewer-caption]") as HTMLElement;
    expect(line()).toHaveTextContent("Lot 12 on the rostrum");
    expect(line()).not.toHaveTextContent(CAPTION.title);
    fireEvent.click(screen.getAllByRole("button", { name: "Next image" })[0] as HTMLElement);
    expect(line()).toHaveTextContent(CAPTION.title);
  });

  it("leaves a video's own keys to its controls", () => {
    const onIndexChange = vi.fn();
    const video: ViewerSlide = { kind: "video", src: "/film.mp4" };
    const { baseElement } = render(
      <Harness slides={[video, image(1)]} onIndexChange={onIndexChange} />,
    );
    fireEvent.keyDown(baseElement.querySelector("video") as HTMLVideoElement, {
      key: "ArrowRight",
    });
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it("draws a wall slide as a placeholder, and the pill goes there and back", () => {
    const withWall: ViewerSlide[] = [
      image(1),
      { kind: "wall", scale: { heightCm: 90, widthCm: 120 }, imageSrc: null },
    ];
    const { baseElement } = render(<Harness slides={withWall} />);
    fireEvent.click(screen.getAllByRole("button", { name: "See it on a wall" })[0] as HTMLElement);
    expect(baseElement.querySelector('[data-viewer-state="wall"]')).not.toBeNull();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Back to the picture" })[0] as HTMLElement,
    );
    expect(regionName()).toBe("Image 1 of 2");
  });

  it("shows no wall pill without a wall slide", () => {
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "See it on a wall" })).toBeNull();
  });
});

describe("accessibility", () => {
  it("has no axe violations with several pictures", async () => {
    const { baseElement } = render(<Harness />);
    const axe = (await import("axe-core")).default;
    const results = await axe.run(baseElement, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it("has no axe violations in the failed state", async () => {
    const { baseElement } = render(<Harness slides={[image(1)]} />);
    fireEvent.error(screen.getAllByRole("img")[0] as HTMLElement);
    const axe = (await import("axe-core")).default;
    const results = await axe.run(baseElement, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
