/** @vitest-environment jsdom */
import BasketPage from "@/app/basket/page";
import type { OrderSummary } from "@auction/shop-contracts";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const orders = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/shop-viewer-state.server", () => ({
  loadShopViewerState: async () => ({ kind: "authenticated", emailVerified: true }),
}));
vi.mock("@/lib/shop-commerce.server", () => ({
  fetchShopBasket: async () => ({ status: "empty" }),
  listShopOrders: async () => ({ status: "ok", data: orders.list }),
}));
vi.mock("@/lib/shop-api.server", () => ({
  fetchPublicArtworks: async () => ({ items: [] }),
}));
vi.mock("@/components/basket/basket-lines.client", () => ({
  BasketLinesClient: ({ emptyState }: { emptyState: ReactNode }) => <>{emptyState}</>,
}));
vi.mock("@/components/basket/shop-basket-cancel-notice.client", () => ({
  ShopBasketCancelNotice: () => null,
}));
vi.mock("@/components/basket/shop-basket-resume-payment.client", () => ({
  ShopBasketResumePayment: ({ order }: { order: OrderSummary }) => (
    <p data-testid="resume-payment">Resume payment {order.reference}</p>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/basket",
  useRouter: () => ({ refresh: () => {}, replace: () => {}, push: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

function unpaid(reference: string, overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    orderId: "00000000-0000-4000-8000-000000000001",
    reference,
    status: "pending_payment",
    fulfilment: "collect_new_cavendish",
    merchandiseSubtotalPence: 45_000,
    fulfilmentSurchargePence: 0,
    totalPence: 45_000,
    lines: [],
    createdAt: "2026-11-20T10:00:00.000Z",
    paidAt: null,
    deliveryAddress: null,
    checkoutExpiresAt: null,
    ...overrides,
  };
}

describe("basket page with a print reserved for the shopper in the gallery", () => {
  afterEach(() => {
    cleanup();
    orders.list = [];
  });

  it("never offers to resume payment for it: the shopper pays the gallery", async () => {
    orders.list = [unpaid("LAX-S-20001", { soldInGallery: true })];
    render(await BasketPage());
    expect(screen.queryByTestId("resume-payment")).toBeNull();
  });

  it("still offers to resume a real online checkout listed beside it", async () => {
    orders.list = [
      unpaid("LAX-S-20001", { soldInGallery: true }),
      unpaid("LAX-S-20002", { checkoutExpiresAt: "2099-01-01T00:00:00.000Z" }),
    ];
    render(await BasketPage());
    expect(screen.getByTestId("resume-payment").textContent).toContain("LAX-S-20002");
  });
});
