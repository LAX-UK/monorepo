import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { MediaImage } from "./media-image.js";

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

describe("MediaImage blur-up", () => {
  it("lazy with a preview: the preview is the frame's background and the picture fades in", () => {
    render(
      <MediaImage
        src="/a.jpg"
        alt="A"
        label="Cover"
        loading="lazy"
        blurDataURL={PREVIEW}
        plate="#112233"
      />,
    );

    const image = screen.getByAltText("A");
    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
    expect(frameOf("A").style.backgroundColor).toBe("");
    expect(hatch("Cover")).not.toBeInTheDocument();
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveClass("lax-image-fade");
    expect(image).not.toHaveClass("opacity-100");
    expect(image).not.toHaveAttribute("placeholder");
    fireEvent.load(image);
    expect(image).toHaveClass("opacity-100");
  });

  it("eager with a preview: shows the preview and is never held back", () => {
    render(<MediaImage src="/a.jpg" alt="A" label="Cover" loading="eager" blurDataURL={PREVIEW} />);

    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
    expect(screen.getByAltText("A")).toHaveAttribute("loading", "eager");
  });

  it("priority: no preview, no plate, the hatch as today", () => {
    render(
      <MediaImage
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
    expect(hatch("Cover")).toBeInTheDocument();
    expect(screen.getByAltText("A")).not.toHaveAttribute("loading", "lazy");
  });

  it("plate only: the plate colour is the background, without the hatch", () => {
    render(<MediaImage src="/a.jpg" alt="A" label="Cover" loading="lazy" plate="#112233" />);

    expect(frameOf("A").style.backgroundColor).toBe("rgb(17, 34, 51)");
    expect(frameOf("A").style.backgroundImage).toBe("");
    expect(hatch("Cover")).not.toBeInTheDocument();
  });

  it("an invalid plate is not drawn: the hatch shows", () => {
    render(<MediaImage src="/a.jpg" alt="A" label="Cover" loading="lazy" plate="red; x:y" />);

    expect(frameOf("A").style.backgroundColor).toBe("");
    expect(hatch("Cover")).toBeInTheDocument();
  });

  it("neither: the hatch shows until the picture loads", () => {
    render(<MediaImage src="/a.jpg" alt="A" label="Cover" loading="lazy" />);

    expect(hatch("Cover")).toBeInTheDocument();
    fireEvent.load(screen.getByAltText("A"));
    expect(hatch("Cover")).not.toBeInTheDocument();
  });

  it("failed: the hatch replaces the preview", () => {
    render(
      <MediaImage
        src="/a.jpg"
        alt="A"
        label="Cover"
        loading="lazy"
        blurDataURL={PREVIEW}
        plate="#112233"
      />,
    );

    const frame = frameOf("A");
    fireEvent.error(screen.getByAltText("A"));
    expect(screen.queryByAltText("A")).not.toBeInTheDocument();
    expect(hatch("Cover")).toBeInTheDocument();
    expect(frame.style.backgroundImage).toBe("");
    expect(frame.style.backgroundColor).toBe("");
  });

  it("missing: the hatch, whatever preview is given", () => {
    const { container } = render(
      <MediaImage src={null} alt="A" label="Cover" blurDataURL={PREVIEW} plate="#112233" />,
    );

    expect(hatch("Cover")).toBeInTheDocument();
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.style.backgroundImage).toBe("");
    expect(frame.style.backgroundColor).toBe("");
  });

  it("keeps the aspect ratio beside the preview", () => {
    render(<MediaImage src="/a.jpg" alt="A" label="Cover" aspect={[4, 5]} blurDataURL={PREVIEW} />);

    expect(frameOf("A").style.aspectRatio).toBe("4 / 5");
    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
  });

  it("the preview is centred, like the object-cover picture over it", () => {
    render(
      <MediaImage src="/a.jpg" alt="A" loading="lazy" aspect={[4, 5]} blurDataURL={PREVIEW} />,
    );

    expect(frameOf("A")).toHaveClass("bg-cover", "bg-center", "bg-no-repeat");
    expect(screen.getByAltText("A")).toHaveClass("object-cover");
  });

  it("loaded -> frame has no background", () => {
    render(
      <MediaImage src="/a.jpg" alt="A" loading="lazy" blurDataURL={PREVIEW} plate="#112233" />,
    );

    fireEvent.load(screen.getByAltText("A"));
    expect(frameOf("A").style.backgroundImage).toBe("");
    expect(frameOf("A").style.backgroundColor).toBe("");
  });

  it("a fading picture keeps the preview until the fade ends, then the frame has no background", () => {
    render(<MediaImage src="/a.jpg" alt="A" loading="lazy" blurDataURL={PREVIEW} />);
    const image = screen.getByAltText("A");
    Object.defineProperty(image, "getAnimations", {
      value: () => [{ transitionProperty: "opacity" }],
    });

    fireEvent.load(image);
    expect(frameOf("A").style.backgroundImage).toBe(`url("${PREVIEW}")`);
    const end = createEvent.transitionEnd(image);
    Object.defineProperty(end, "propertyName", { value: "opacity" });
    fireEvent(image, end);
    expect(frameOf("A").style.backgroundImage).toBe("");
  });
});
