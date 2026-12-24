import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { MediaImageServer } from "./media-image.server.js";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    sizes: _sizes,
    unoptimized: _unoptimized,
    ...props
  }: ComponentProps<"img"> & {
    fill?: boolean;
    priority?: boolean;
    sizes?: string;
    unoptimized?: boolean;
  }) => (
    // biome-ignore lint/a11y/useAltText: alt is supplied by the component under test.
    <img {...props} />
  ),
}));

const PREVIEW = "data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";
const frameOf = (name: string) => screen.getByAltText(name).parentElement as HTMLElement;
const hatch = (label: string) => screen.queryByLabelText(`${label} placeholder`);

describe("MediaImageServer blur-up", () => {
  it("lazy with a preview: the preview is the frame's background and the picture fades in", () => {
    render(
      <MediaImageServer src="/a.jpg" alt="A" label="Cover" blurDataURL={PREVIEW} plate="#112233" />,
    );

    const image = screen.getByAltText("A");
    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
    expect(frameOf("A").style.backgroundColor).toBe("");
    expect(image).toHaveClass("lax-image-fade");
    expect(image).not.toHaveClass("opacity-100");
    expect(image).not.toHaveAttribute("placeholder");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
  });

  it("priority: no preview, no plate, the hatch as today", () => {
    render(
      <MediaImageServer
        src="/a.jpg"
        alt="A"
        label="Cover"
        priority
        blurDataURL={PREVIEW}
        plate="#112233"
      />,
    );

    const frame = frameOf("A");
    expect(frame.style.backgroundImage).toBe("");
    expect(frame.style.backgroundColor).toBe("");
    expect(screen.getByAltText("A")).toHaveClass("lax-image-fade");
  });

  it("plate only: the plate colour is the background, without the hatch", () => {
    render(<MediaImageServer src="/a.jpg" alt="A" label="Cover" plate="#112233" />);

    expect(frameOf("A").style.backgroundColor).toBe("rgb(17, 34, 51)");
    expect(frameOf("A").style.backgroundImage).toBe("");
  });

  it("an invalid plate is not drawn", () => {
    render(<MediaImageServer src="/a.jpg" alt="A" label="Cover" plate="red; x:y" />);

    expect(frameOf("A").style.backgroundColor).toBe("");
    expect(frameOf("A").getAttribute("style") ?? "").not.toContain("red");
  });

  it("neither: no background, and the picture fades in once loaded", () => {
    render(<MediaImageServer src="/a.jpg" alt="A" label="Cover" />);

    const image = screen.getByAltText("A");
    expect(frameOf("A").getAttribute("style") ?? "").toBe("");
    expect(image).not.toHaveClass("opacity-100");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
  });

  it("failed: the hatch replaces the preview", () => {
    render(
      <MediaImageServer src="/a.jpg" alt="A" label="Cover" blurDataURL={PREVIEW} plate="#112233" />,
    );

    fireEvent.error(screen.getByAltText("A"));
    expect(screen.queryByAltText("A")).not.toBeInTheDocument();
    // The opaque hatch fills the frame over the preview.
    expect(hatch("Cover")).toBeInTheDocument();
  });

  it("missing: only the hatch, whatever preview is given", () => {
    const { container } = render(
      <MediaImageServer src={null} alt="A" label="Cover" blurDataURL={PREVIEW} plate="#112233" />,
    );

    expect(hatch("Cover")).toBeInTheDocument();
    expect(container.querySelector("[style]")).toBeNull();
  });

  it("keeps the aspect ratio beside the preview", () => {
    render(
      <MediaImageServer src="/a.jpg" alt="A" label="Cover" aspect={[4, 5]} blurDataURL={PREVIEW} />,
    );

    expect(frameOf("A").style.aspectRatio).toBe("4 / 5");
    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
  });

  it("the preview is centred, like the object-cover picture over it", () => {
    render(<MediaImageServer src="/a.jpg" alt="A" aspect={[4, 5]} blurDataURL={PREVIEW} />);

    expect(frameOf("A")).toHaveClass("bg-cover", "bg-center", "bg-no-repeat");
  });

  it("loaded -> frame has no background", () => {
    render(<MediaImageServer src="/a.jpg" alt="A" blurDataURL={PREVIEW} plate="#112233" />);

    fireEvent.load(screen.getByAltText("A"));
    expect(frameOf("A").style.backgroundImage).toBe("");
    expect(frameOf("A").style.backgroundColor).toBe("");
  });

  it("a fading picture keeps the preview until the fade ends", () => {
    render(<MediaImageServer src="/a.jpg" alt="A" blurDataURL={PREVIEW} />);
    const image = screen.getByAltText("A");
    Object.defineProperty(image, "getAnimations", {
      value: () => [{ transitionProperty: "opacity" }],
    });

    fireEvent.load(image);
    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
    fireEvent.transitionEnd(image);
    expect(frameOf("A").style.backgroundImage).toBe("");
  });
});
