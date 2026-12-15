/** @vitest-environment jsdom */
import { ShopOrderConfirmation } from "@/components/checkout/shop-order-confirmation";
import type { OrderConfirmationVm } from "@/lib/checkout/order-confirmation.vm";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-next-link="" {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/account/shop-order-lines", () => ({
  ShopOrderLines: () => null,
  ShopOrderTotals: () => null,
}));

afterEach(cleanup);

function vm(invoiceHref: string | null): OrderConfirmationVm {
  return {
    heading: "Thank you",
    reference: "LAX-1",
    receiptLine: "A receipt is on its way.",
    nextSteps: [],
    orderHref: "/account/orders/o1",
    invoiceHref,
    lines: [],
    totals: {} as OrderConfirmationVm["totals"],
    delivery: { method: "Delivery", lines: [] } as unknown as OrderConfirmationVm["delivery"],
  };
}

describe("ShopOrderConfirmation invoice link", () => {
  it("is a plain download anchor, not a prefetched next/link", () => {
    render(<ShopOrderConfirmation confirmation={vm("/account/orders/o1/invoice")} />);
    const link = screen.getByRole("link", { name: "Download invoice (PDF)" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/account/orders/o1/invoice");
    expect(link.hasAttribute("download")).toBe(true);
    expect(link.hasAttribute("data-next-link")).toBe(false);
  });

  it("omits the link when there is no invoice", () => {
    render(<ShopOrderConfirmation confirmation={vm(null)} />);
    expect(screen.queryByRole("link", { name: /invoice/i })).toBeNull();
  });
});
