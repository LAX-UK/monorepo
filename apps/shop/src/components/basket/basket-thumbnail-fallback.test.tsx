/** @vitest-environment jsdom */
import { BasketLinesClient } from "@/components/basket/basket-lines.client";
import type { BasketLine } from "@auction/shop-contracts";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/actions/basket.actions", () => ({
  addArtworkToBasket: vi.fn(),
  addMerchandiseVariantToBasket: vi.fn(),
  removeBasketLine: vi.fn(),
  setBasketLineQuantity: vi.fn(),
  setMerchandiseBasketLineQuantity: vi.fn(),
}));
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

const line: BasketLine = {
  lineId: "00000000-0000-4000-8000-000000000001",
  artworkSlug: "warm-basket",
  artworkTitle: "Warm Basket",
  productVariantId: null,
  productSlug: null,
  productTitle: null,
  variantSku: null,
  unitPricePence: 12000,
  quantity: 1,
  soldOut: false,
  priceChanged: false,
  outOfStock: false,
  imageUrl: "/warm.webp",
  artistName: "Emmett King",
  artistSlug: "emmett-king",
  editionSize: 24,
  editionLine: "Limited edition of 24 · Hand-signed",
  orderLimit: 2,
  maxQuantity: 2,
};

const show = (l: BasketLine) =>
  render(
    <BasketLinesClient
      lines={[l]}
      summaryActions={<a href="/checkout">Checkout</a>}
      emptyState={<p>Your basket is empty</p>}
    />,
  );

describe("basket line thumbnail", () => {
  it("shows the hatch on the mat when the line has no picture", () => {
    const { container } = show({ ...line, imageUrl: null });
    const mat = container.querySelector(".shop-basket__thumb");
    expect(mat?.querySelector("img")).toBeNull();
    expect(mat?.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch on the mat when the picture fails", () => {
    const { container } = show(line);
    const mat = container.querySelector(".shop-basket__thumb");
    const img = mat?.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(mat?.querySelector("img")).toBeNull();
    expect(mat?.querySelector("svg pattern")).not.toBeNull();
  });
});
