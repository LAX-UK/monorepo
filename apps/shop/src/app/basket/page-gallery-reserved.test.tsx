/** @vitest-environment jsdom */
import BasketPage from "@/app/basket/page";
import type { OrderSummary } from "@auction/shop-contracts";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const orders = vi.hoisted(() => ({ items: [] as OrderSummary[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/shop-viewer-state.server", () => ({
  loadShopViewerState: async () => ({ kind: "authenticated", emailVerified: true }),
}));
vi.mock("@/lib/shop-runtime-flags", () => ({ shopExpressCheckoutPublishableKey: () => null }));
vi.mock("@/lib/shop-commerce.server", () => ({
  fetchShopBasket: async () => ({
    status: "ok",
    data: {
      basketId: "00000000-0000-4000-8000-0000000000b1",
      lines: [{ basketLineId: "l-1", quantity: 1, priceChanged: false, outOfStock: false }],
      merchandiseSubtotalPence: 8500,
      expiresAt: "2026-11-24T12:00:00.000Z",
    },
  }),
  listShopOrders: async () => ({ status: "ok", data: orders.items }),
}));
vi.mock("@/lib/shop-api.server", () => ({ fetchPublicArtworks: async () => ({ items: [] }) }));
vi.mock("@/components/basket/basket-lines.client", () => ({
  BasketLinesClient: ({ summaryActions }: { summaryActions: ReactNode }) => <>{summaryActions}</>,
}));
vi.mock("@/components/basket/shop-basket-cancel-notice.client", () => ({
  ShopBasketCancelNotice: () => null,
}));
vi.mock("@/components/basket/shop-basket-resume-payment.client", () => ({
  ShopBasketResumePayment: ({ order }: { order: OrderSummary }) => (
    <p>Resume payment for {order.reference}</p>
  ),
}));
vi.mock("@/components/checkout/express-checkout-row.client", () => ({
  ExpressCheckoutRow: () => null,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/basket",
  useRouter: () => ({ refresh: () => {}, replace: () => {}, push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

function unpaid(reference: string, overrides: Partial<OrderSummary>): OrderSummary {
  return {
    orderId: "00000000-0000-4000-8000-0000000000c1",
    reference,
    status: "pending_payment",
    fulfilment: "collect_new_cavendish",
    merchandiseSubtotalPence: 45000,
    fulfilmentSurchargePence: 0,
    totalPence: 45000,
    lines: [],
    createdAt: "2026-11-20T10:00:00.000Z",
    paidAt: null,
    deliveryAddress: null,
    vatIncludedPence: null,
    vatRateBp: null,
    ...overrides,
  } as OrderSummary;
}

describe("basket page, for a client with a gallery sale Reserved for them", () => {
  afterEach(cleanup);

  it("keeps Checkout and offers no Resume payment for the gallery sale", async () => {
    orders.items = [unpaid("LAX-S-20001", { soldInGallery: true, checkoutExpiresAt: null })];
    render(await BasketPage());
    expect(screen.queryByText(/Resume payment/)).toBeNull();
    expect(screen.getByRole("link", { name: "Checkout" })).toBeTruthy();
  });

  it("still offers to resume the client's own online checkout", async () => {
    orders.items = [
      unpaid("LAX-S-20001", { soldInGallery: true, checkoutExpiresAt: null }),
      unpaid("LAX-S-20002", {
        orderId: "00000000-0000-4000-8000-0000000000c2",
        checkoutExpiresAt: "2026-11-24T12:00:00.000Z",
      }),
    ];
    render(await BasketPage());
    expect(screen.getByText("Resume payment for LAX-S-20002")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Checkout" })).toBeNull();
  });
});
