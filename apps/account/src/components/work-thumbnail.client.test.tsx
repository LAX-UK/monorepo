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
