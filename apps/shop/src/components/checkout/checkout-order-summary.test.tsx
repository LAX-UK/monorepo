/** @vitest-environment jsdom */
import { CheckoutSummaryDisclosure } from "@/components/checkout/checkout-order-summary";
import type { BasketLine, BasketView } from "@auction/shop-contracts";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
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

const show = (l: BasketLine) => {
  const basket: BasketView = {
    basketId: "00000000-0000-4000-8000-000000000009",
    lines: [l],
    merchandiseSubtotalPence: 12000,
    expiresAt: "2030-01-01T00:00:00.000Z",
  };
  return render(<CheckoutSummaryDisclosure basket={basket} fulfilment="uk_insured_delivery" />);
};

describe("checkout summary thumbnail", () => {
  it("shows the hatch on the box when the line has no picture", () => {
    const { container } = show({ ...line, imageUrl: null });
    const box = container.querySelector(".shop-checkout__summary-thumb");
    expect(box?.querySelector("img")).toBeNull();
    expect(box?.querySelector("svg pattern")).not.toBeNull();
  });

  it("shows the hatch on the box when the picture fails", () => {
    const { container } = show(line);
    const box = container.querySelector(".shop-checkout__summary-thumb");
    const img = box?.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img as HTMLImageElement);
    expect(box?.querySelector("img")).toBeNull();
    expect(box?.querySelector("svg pattern")).not.toBeNull();
  });
});
