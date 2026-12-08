// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SpotlightPortrait } from "./art-hub-spotlight-portrait.client";

afterEach(cleanup);

describe("SpotlightPortrait", () => {
  it("falls back to the round initials, not a hatched tile, when the portrait fails", () => {
    const { container } = render(<SpotlightPortrait name="Flora Powers" src="/gone.webp" />);
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(container.textContent).toContain("FP");
    expect(container.querySelector(".size-24")).not.toBeNull();
    expect(container.querySelector(".aspect-square")).toBeNull();
  });
});
