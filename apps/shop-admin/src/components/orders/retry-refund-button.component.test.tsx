// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LaxStaffAccessProvider } from "../lax-staff-access-provider.client";

const retryOrderRefund = vi.fn();
vi.mock("@/server/application/admin-operations-actions.server", () => ({
  retryOrderRefund,
  cancelOrderAfterPossession: vi.fn(),
  createProductionTask: vi.fn(),
  updateFramingTask: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/o-1",
}));

const { RetryRefundButton } = await import("./order-actions.client");

const renderButton = () =>
  render(
    <LaxStaffAccessProvider capabilities={["refund.write"]} roleLabel="Admin">
      <RetryRefundButton refundId="r-1" label="£40.00" />
    </LaxStaffAccessProvider>,
  );

/** Opens the confirm and confirms it. */
async function confirmRetry() {
  renderButton();
  fireEvent.click(screen.getByRole("button", { name: "Retry refund of £40.00" }));
  const confirm = await screen.findByRole("dialog", { name: "Retry refund of £40.00?" });
  fireEvent.click(within(confirm).getByText("Retry refund of £40.00", { selector: "button" }));
}

describe("RetryRefundButton", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("asks before sending the refund again (STF-4)", async () => {
    retryOrderRefund.mockResolvedValue({ ok: true, data: {} });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Retry refund of £40.00" }));
    expect(retryOrderRefund).not.toHaveBeenCalled();

    const confirm = await screen.findByRole("dialog", { name: "Retry refund of £40.00?" });
    fireEvent.click(within(confirm).getByText("Retry refund of £40.00", { selector: "button" }));
    await waitFor(() =>
      expect(retryOrderRefund).toHaveBeenCalledWith(expect.objectContaining({ refundId: "r-1" })),
    );
  });

  it("opens Confirm it's you when the refund needs a recent sign-in (STF-4)", async () => {
    retryOrderRefund.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again to continue.",
    });
    await confirmRetry();
    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toHaveTextContent(
      "To retry the refund of £40.00, sign in again.",
    );
  });

  it("shows any other failure inside the confirm", async () => {
    retryOrderRefund.mockResolvedValue({ ok: false, kind: "failed", message: "Stripe is down" });
    await confirmRetry();
    expect(await screen.findByRole("alert")).toHaveTextContent("Stripe is down");
    expect(screen.getByRole("dialog", { name: "Retry refund of £40.00?" })).toBeInTheDocument();
  });
});
