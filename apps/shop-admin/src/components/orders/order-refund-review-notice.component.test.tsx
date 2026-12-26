// @vitest-environment jsdom
import type { AdminOrderDetail } from "@auction/shop-contracts";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/o-1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

const { OrderDetailView, orderPermissions } = await import("./order-detail-view");

const PAYOUT = "9d000000-1111-4222-8333-444455556666";
const DETAIL = {
  orderId: "0f0e0d0c-0b0a-4908-8706-050403020100",
  reference: "LAX-S-10432",
  status: "paid",
  fulfilment: "unfulfilled",
  totalPence: 40_000,
  buyerSubjectId: "buyer-1",
  buyerName: "A. Sample",
  buyerEmail: "a.sample@example.test",
  stripeCheckoutSessionId: null,
  stripePaymentIntentId: null,
  paidAt: "2026-11-14T15:00:00.000Z",
  createdAt: "2026-11-14T14:55:00.000Z",
  lines: [],
  fulfilmentRecord: null,
  refunds: [],
  activity: [],
  payoutsToReview: [{ payoutId: PAYOUT, payeeName: "Mira Hale" }],
} as unknown as AdminOrderDetail;

describe("the refund review notice on an order", () => {
  it("tells finance the artist's payout is on hold, and links to its review", () => {
    render(
      <OrderDetailView detail={DETAIL} permissions={orderPermissions(["payout.mark_paid"])} />,
    );
    expect(
      screen.getByText("The artist's payout is on hold until the refund is reviewed."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review refund" })).toHaveAttribute(
      "href",
      `/payouts?view=refund_review&payout=${PAYOUT}&review=1`,
    );
  });

  it("tells everyone else where it is reviewed, with no action", () => {
    render(<OrderDetailView detail={DETAIL} permissions={orderPermissions(["order.read"])} />);
    expect(
      screen.getByText(
        "The artist's payout is on hold until the refund is reviewed. Finance reviews it in Payouts.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review refund" })).not.toBeInTheDocument();
  });

  it("says nothing when no payout waits", () => {
    render(
      <OrderDetailView
        detail={{ ...DETAIL, payoutsToReview: [] }}
        permissions={orderPermissions(["payout.mark_paid"])}
      />,
    );
    expect(screen.queryByText(/payout is on hold/)).not.toBeInTheDocument();
  });
});
