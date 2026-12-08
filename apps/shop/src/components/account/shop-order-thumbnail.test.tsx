/** @vitest-environment jsdom */
import { ShopOrderThumbnail } from "@/components/account/shop-order-thumbnail";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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

describe("ShopOrderThumbnail", () => {
  it("shows the hatch when there is no picture", () => {
    const { container } = render(<ShopOrderThumbnail src={null} size={48} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch, not a broken picture, when the picture fails", () => {
    const { container } = render(<ShopOrderThumbnail src="/gone.webp" size={64} />);
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });
});
