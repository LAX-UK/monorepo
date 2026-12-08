/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ArtShopEditions } from "./art-shop-editions";

vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    sizes: _sizes,
    unoptimized: _unoptimized,
    placeholder: _placeholder,
    blurDataURL: _blur,
    ...props
  }: React.ComponentProps<"img"> & Record<string, unknown>) => (
    // biome-ignore lint/a11y/useAltText: alt is supplied by the component under test.
    <img {...props} />
  ),
}));
beforeAll(() => {
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

afterEach(cleanup);

const edition = {
  slug: "warm-print",
  href: "https://shop.example/warm-print",
  title: "Warm Print",
  editionLine: "Edition of 24",
  priceLabel: "£120",
  imageUrl: "/warm.webp",
  artistName: "Emmett King",
} as never;

describe("ArtShopEditions thumbnail", () => {
  it("shows the artist initials on the hatch when there is no picture", () => {
    const { container } = render(
      <ArtShopEditions editions={[{ ...(edition as object), imageUrl: null } as never]} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
    expect(screen.getByText("EK")).toBeTruthy();
  });

  it("shows the hatch when the picture fails", () => {
    const { container } = render(<ArtShopEditions editions={[edition]} />);
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });
});
