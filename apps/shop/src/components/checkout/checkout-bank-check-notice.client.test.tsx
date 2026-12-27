/** @vitest-environment jsdom */
import { resumeCheckoutPayment } from "@/app/actions/resume-checkout.actions";
import { CheckoutBankCheckNotice } from "@/components/checkout/checkout-bank-check-notice.client";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume-checkout.actions", () => ({ resumeCheckoutPayment: vi.fn() }));

describe("CheckoutBankCheckNotice", () => {
  afterEach(() => {
    cleanup();
    vi.mocked(resumeCheckoutPayment).mockReset();
  });

  it("says in plain words that the check was not finished and nothing was charged", () => {
    render(<CheckoutBankCheckNotice orderId="order-1" />);
    const notice = screen.getByRole("status");
    expect(notice.getAttribute("data-tone")).toBe("warning");
    expect(notice.textContent).toContain("Your bank check was not finished");
    expect(notice.textContent).toContain("Nothing was charged");
  });

  it.each(["Try the same card again", "Choose another method"])(
    "%s reopens payment for the same order",
    async (name) => {
      vi.mocked(resumeCheckoutPayment).mockResolvedValue({
        kind: "error",
        message: "The payment could not be opened.",
      });
      render(<CheckoutBankCheckNotice orderId="order-1" />);
      fireEvent.click(screen.getByRole("button", { name }));
      await waitFor(() => expect(resumeCheckoutPayment).toHaveBeenCalledWith("order-1"));
      expect(resumeCheckoutPayment).toHaveBeenCalledTimes(1);
    },
  );

  it("shows why payment could not reopen and lets the shopper try again", async () => {
    vi.mocked(resumeCheckoutPayment).mockResolvedValue({
      kind: "error",
      message: "The payment could not be opened.",
    });
    render(<CheckoutBankCheckNotice orderId="order-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Try the same card again" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The payment could not be opened.");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Try the same card again" })).toHaveProperty(
        "disabled",
        false,
      ),
    );
  });
});
