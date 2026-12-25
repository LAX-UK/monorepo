/** @vitest-environment jsdom */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WorkThumbnail } from "./work-thumbnail.client";

afterEach(cleanup);

describe("WorkThumbnail", () => {
  it("shows the hatch when there is no picture", () => {
    const { container } = render(<WorkThumbnail src={null} className="size-12" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch, not a broken picture, when the picture fails", () => {
    const { container } = render(<WorkThumbnail src="/gone.webp" className="size-12" />);
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });
});

describe("WorkThumbnail preview", () => {
  const PREVIEW = "data:image/jpeg;base64,/9j/AAAA";

  it("holds the stored preview under a lazy picture until it loads", () => {
    const { container } = render(
      <WorkThumbnail src="/a.webp" className="size-12" blurDataURL={PREVIEW} plate="#112233" />,
    );
    const frame = container.querySelector(".lax-frame") as HTMLElement;
    expect(frame.style.backgroundImage).toContain(PREVIEW);
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.className).toContain("lax-image-fade");
    expect(img.className).not.toContain("opacity-100");
    fireEvent.load(img);
    expect(img.className).toContain("opacity-100");
  });

  it("falls back to the plate when there is no preview", () => {
    const { container } = render(
      <WorkThumbnail src="/a.webp" className="size-12" plate="#112233" />,
    );
    const frame = container.querySelector(".lax-frame") as HTMLElement;
    expect(frame.style.backgroundColor).toBe("rgb(17, 34, 51)");
  });

  it("ignores a preview that is not an inline image and a colour that is not #rrggbb", () => {
    const { container } = render(
      <WorkThumbnail
        src="/a.webp"
        className="size-12"
        blurDataURL="https://evil.test/x.png"
        plate="red"
      />,
    );
    const frame = container.querySelector(".lax-frame") as HTMLElement;
    expect(frame.style.backgroundImage).toBe("");
    expect(frame.style.backgroundColor).toBe("");
    expect(container.querySelector("img")).not.toBeNull();
    // Neither applies: the hatched placeholder shows while the picture loads.
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch under a picture with neither preview nor plate until it loads", () => {
    const { container } = render(<WorkThumbnail src="/a.webp" className="size-12" />);
    expect(container.querySelector("svg pattern")).not.toBeNull();
    fireEvent.load(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("svg pattern")).toBeNull();
    expect(container.querySelector("img")).not.toBeNull();
  });

  it("shows the hatch, never the preview, when the picture fails", () => {
    const { container } = render(
      <WorkThumbnail src="/gone.webp" className="size-12" blurDataURL={PREVIEW} plate="#112233" />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".lax-frame")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch, not the preview, when there is no picture", () => {
    const { container } = render(
      <WorkThumbnail src={null} className="size-12" blurDataURL={PREVIEW} plate="#112233" />,
    );
    expect(container.querySelector(".lax-frame")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });
});
