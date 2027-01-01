import {
  BidLimitDialog,
  type BidLimitTarget,
} from "@/components/admin/sale-detail/tabs/bid-limit-dialog";
import { adminSetSaleRegistrationBidLimitResultAction } from "@/lib/actions/admin";
import { notify } from "@/lib/ui/notify";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();

vi.mock("@/lib/actions/admin", () => ({
  adminSetSaleRegistrationBidLimitResultAction: vi.fn(),
}));

vi.mock("@/lib/ui/notify", () => ({ notify: { success: vi.fn() } }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}));

vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const save = vi.mocked(adminSetSaleRegistrationBidLimitResultAction);

function open(overrides: Partial<BidLimitTarget> = {}) {
  const onClose = vi.fn();
  render(
    <BidLimitDialog
      saleId="sale-1"
      currency="GBP"
      target={{
        registrationId: "reg-1",
        bidder: "Ada Lovelace",
        limitMinor: null,
        ...overrides,
      }}
      onClose={onClose}
    />,
  );
  return { onClose };
}

const amount = () => screen.getByRole("textbox", { name: "Bid limit" });
const type = (text: string) => fireEvent.change(amount(), { target: { value: text } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => vi.clearAllMocks());

describe("BidLimitDialog", () => {
  it("sets a limit in whole pounds and says so", async () => {
    save.mockResolvedValue({ ok: true });
    const { onClose } = open();

    type("50,000");
    press("Set limit");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith({
      saleId: "sale-1",
      registrationId: "reg-1",
      bidLimit: 50000,
    });
    expect(notify.success).toHaveBeenCalledWith("Bid limit for Ada Lovelace set to £50,000.00");
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps an unusable amount in the field with its reason and sends nothing", () => {
    open();

    press("Set limit");
    expect(screen.getByText("Enter a bid limit in pounds")).toBeInTheDocument();

    type("250.50");
    press("Set limit");
    expect(screen.getByText("Enter whole pounds, for example 50,000")).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it("removes a limit when the field is emptied", async () => {
    save.mockResolvedValue({ ok: true });
    open({ limitMinor: 2_500_000 });

    expect(amount()).toHaveValue("25,000.00");
    type("");
    press("Remove limit");

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith("Bid limit removed for Ada Lovelace"),
    );
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ bidLimit: null }));
  });

  it("keeps a failure in the dialog", async () => {
    save.mockResolvedValue({ ok: false, error: "Something went wrong" });
    const { onClose } = open();

    type("100");
    press("Set limit");

    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stops saving once the registration is no longer approved", async () => {
    save.mockResolvedValue({
      ok: false,
      error: "Only approved registrations can update bid limits",
      errorCode: "registration_not_approved",
      status: 409,
    });
    open();

    type("100");
    press("Set limit");

    expect(await screen.findByText(/no longer approved/)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    // The button shows it is working until the save's transition ends.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Set limit" })).toHaveAttribute(
        "aria-disabled",
        "true",
      ),
    );
  });

  it("asks staff to confirm it's them when the sign-in is stale", async () => {
    save.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      errorCode: "step_up_required",
    });
    open();

    type("100");
    press("Set limit");

    expect(await screen.findByRole("dialog", { name: "Confirm it’s you" })).toBeInTheDocument();
  });
});
