/** @vitest-environment jsdom */
import { resumeCheckoutPayment } from "@/app/actions/resume-checkout.actions";
import { ShopBasketResumePayment } from "@/components/basket/shop-basket-resume-payment.client";
import type { OrderSummary } from "@auction/shop-contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume-checkout.actions", () => ({ resumeCheckoutPayment: vi.fn() }));

const order = { orderId: "order-1", totalPence: 12_500 } as OrderSummary;

describe("ShopBasketResumePayment", () => {
  afterEach(() => {
    cleanup();
    vi.mocked(resumeCheckoutPayment).mockReset();
  });

  it("is the Shop commerce button, busy and disabled while payment opens", async () => {
    let settle: (value: Awaited<ReturnType<typeof resumeCheckoutPayment>>) => void = () => {};
    vi.mocked(resumeCheckoutPayment).mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    render(<ShopBasketResumePayment order={order} />);

    const button = screen.getByRole("button", { name: "Resume payment" });
    expect(button.className).toContain("bg-lax-ink");
    expect(button.getAttribute("aria-busy")).toBeNull();

    fireEvent.click(button);
    await waitFor(() => expect(button.textContent).toBe("Opening payment…"));
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-busy")).toBe("true");

    settle({ kind: "error", message: "The payment could not be opened." });
    await screen.findByRole("alert");
    await waitFor(() => expect(button.textContent).toBe("Resume payment"));
    await waitFor(() => expect(button).toHaveProperty("disabled", false));
  });
});
