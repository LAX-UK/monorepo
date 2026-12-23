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

describe("MediaImageServer", () => {
  it("shows the hatched placeholder when there is no picture", () => {
    render(<MediaImageServer src={null} alt="Harbour" label="Lot artwork" />);
    expect(screen.getByRole("img", { name: "Lot artwork placeholder" })).toBeInTheDocument();
  });

  it("shows the picture when there is one", () => {
    const { container } = render(<MediaImageServer src="https://cdn/a.jpg" alt="Harbour" />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "Harbour");
  });

  it("swaps a picture that cannot load for the same placeholder", () => {
    const { container } = render(
      <MediaImageServer src="https://cdn/gone.jpg" alt="Harbour" label="Lot artwork" />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("img", { name: "Lot artwork placeholder" })).toBeInTheDocument();
  });

  it("swaps a picture that failed before hydration for the placeholder", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    try {
      const { container } = render(<MediaImageServer src="https://cdn/gone.jpg" alt="Harbour" />);
      expect(container.querySelector("img")).toBeNull();
      expect(screen.getByRole("img", { name: "Harbour placeholder" })).toBeInTheDocument();
    } finally {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "complete", original);
    }
  });
});
