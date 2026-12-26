import { ChangeCeilingSheet } from "@/components/admin/bid-ceiling/change-ceiling-sheet";
import { STAFF_STEP_UP_REQUIRED } from "@auction/identity-contracts/staff-step-up";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const handle = vi.fn(() => false);
vi.mock("@/lib/auth/step-up/staff-step-up.client", () => ({
  useAdminStepUp: () => ({ handle, dialog: <div data-testid="step-up-dialog" /> }),
}));
vi.mock("@/lib/admin/bid-ceiling/bid-ceiling.actions", () => ({ changeBidCeilingAction: vi.fn() }));
const success = vi.fn();
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: (m: string) => success(m), error: vi.fn() },
}));

const VIEW = {
  override: null,
  effective: "100000000.00",
  inherited: "100000000.00",
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
};

function setup(
  target: { kind: "lot" | "sale"; id: string } | { kind: "platform" } = {
    kind: "lot",
    id: "lot-1",
  },
  change = vi.fn().mockResolvedValue({ ok: true, data: { ...VIEW, override: "200000000.00" } }),
) {
  const onOpenChange = vi.fn();
  const onChanged = vi.fn();
  render(
    <ChangeCeilingSheet
      open
      onOpenChange={onOpenChange}
      target={target}
      view={VIEW}
      onChanged={onChanged}
      api={{ change }}
    />,
  );
  return { change, onOpenChange, onChanged };
}

const amount = () => screen.getByLabelText(/^(Default )?[Bb]id ceiling/);
const reason = () => screen.getByLabelText(/Reason for change/);
const save = () => screen.getByRole("button", { name: "Save ceiling" });

beforeEach(() => {
  handle.mockReset().mockReturnValue(false);
  success.mockReset();
});
afterEach(cleanup);

describe("ChangeCeilingSheet", () => {
  it("names the field, the reason and the one button as the design words them", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Change bid ceiling" })).toBeInTheDocument();
    expect(amount()).toBeInTheDocument();
    expect(
      screen.getByText(
        "Leave empty to use the sale's ceiling (£100,000,000). Bids above the ceiling are refused.",
      ),
    ).toBeInTheDocument();
    expect(reason()).toBeInTheDocument();
    expect(screen.getByText("Shown in the audit log.")).toBeInTheDocument();
    expect(save()).toBeInTheDocument();
  });

  it("uses the sale and settings hints for a sale and the platform default", () => {
    cleanup();
    setup({ kind: "sale", id: "sale-1" });
    expect(
      screen.getByText(
        "Applies to every lot in this sale unless a lot sets its own. Platform default: £100,000,000.",
      ),
    ).toBeInTheDocument();
    cleanup();
    setup({ kind: "platform" });
    expect(screen.getByLabelText(/^Default bid ceiling/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "The most any bid can be unless a sale or lot raises it. Up to £1,000,000,000.",
      ),
    ).toBeInTheDocument();
  });

  it("sends the amount and the reason, then closes with a confirmation", async () => {
    const { change, onOpenChange, onChanged } = setup();
    fireEvent.change(amount(), { target: { value: "200,000,000" } });
    fireEvent.blur(amount());
    fireEvent.change(reason(), { target: { value: "  Rare collection  " } });
    fireEvent.click(save());
    await waitFor(() => expect(change).toHaveBeenCalled());
    expect(change).toHaveBeenCalledWith(
      { kind: "lot", id: "lot-1" },
      { ceiling: "200000000.00", reason: "  Rare collection  " },
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onChanged).toHaveBeenCalledWith({ ...VIEW, override: "200000000.00" });
    expect(success).toHaveBeenCalledWith("Bid ceiling saved");
  });

  it("clears an override when the amount is left empty on a lot or sale", async () => {
    const { change } = setup();
    fireEvent.change(reason(), { target: { value: "Back to the sale" } });
    fireEvent.click(save());
    await waitFor(() => expect(change).toHaveBeenCalled());
    expect(change.mock.calls[0]?.[1]).toEqual({ ceiling: null, reason: "Back to the sale" });
  });

  it.each([
    ["nothing", ""],
    ["two characters", "ok"],
    ["only spaces", "   "],
  ])("asks for a reason when it is %s, and sends nothing", async (_name, text) => {
    const { change } = setup();
    fireEvent.change(amount(), { target: { value: "200000000" } });
    fireEvent.change(reason(), { target: { value: text } });
    fireEvent.click(save());
    expect(await screen.findAllByText("Enter a reason of at least 3 characters.")).not.toHaveLength(
      0,
    );
    expect(change).not.toHaveBeenCalled();
    // The error summary and the field both name it; the summary links to the field.
    expect(
      screen.getByRole("link", { name: "Enter a reason of at least 3 characters." }),
    ).toBeInTheDocument();
  });

  it("needs an amount for the platform default", async () => {
    const { change } = setup({ kind: "platform" });
    fireEvent.change(reason(), { target: { value: "Smaller house limit" } });
    fireEvent.click(save());
    expect(await screen.findAllByText("Enter an amount in pounds.")).not.toHaveLength(0);
    expect(change).not.toHaveBeenCalled();
  });

  it.each([
    ["ceiling_below_current", "The ceiling can only go up. It is £100,000,000 now."],
    ["ceiling_above_maximum", "The ceiling can be at most £1,000,000,000."],
    [
      "ceiling_below_lot_prices",
      "The ceiling must be at least the lot's high estimate (£120,000,000).",
    ],
  ])(
    "shows %s under the amount and in the summary, and keeps the sheet open",
    async (code, message) => {
      const change = vi.fn().mockResolvedValue({
        ok: false,
        error: message,
        errorCode: code,
        fieldErrors: { ceiling: [message] },
      });
      const { onOpenChange } = setup(undefined, change);
      fireEvent.change(amount(), { target: { value: "90,000,000" } });
      fireEvent.change(reason(), { target: { value: "Testing the refusal" } });
      fireEvent.click(save());
      expect(await screen.findAllByText(message)).toHaveLength(2);
      expect(onOpenChange).not.toHaveBeenCalledWith(false);
      // The reason typed is kept, so the person only fixes the amount.
      expect((reason() as HTMLTextAreaElement).value).toBe("Testing the refusal");
      expect(amount()).toHaveAttribute("aria-invalid", "true");
    },
  );

  it("clears the amount error as soon as the amount is edited", async () => {
    const change = vi.fn().mockResolvedValue({
      ok: false,
      error: "The ceiling can be at most £1,000,000,000.",
      errorCode: "ceiling_above_maximum",
      fieldErrors: { ceiling: ["The ceiling can be at most £1,000,000,000."] },
    });
    setup(undefined, change);
    fireEvent.change(amount(), { target: { value: "2,000,000,000" } });
    fireEvent.change(reason(), { target: { value: "Too much" } });
    fireEvent.click(save());
    await screen.findAllByText("The ceiling can be at most £1,000,000,000.");
    fireEvent.change(amount(), { target: { value: "900,000,000" } });
    expect(
      screen.queryByText("The ceiling can be at most £1,000,000,000."),
    ).not.toBeInTheDocument();
  });

  it("shows another failure as an alert and keeps the sheet open", async () => {
    const change = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "We couldn't save the ceiling. Try again." });
    setup(undefined, change);
    fireEvent.change(reason(), { target: { value: "Because" } });
    fireEvent.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't save the ceiling. Try again.",
    );
  });

  it("hands a stale sign-in to the step-up dialog and does not show it as an error", async () => {
    const change = vi.fn().mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      errorCode: STAFF_STEP_UP_REQUIRED,
    });
    handle.mockReturnValue(true);
    const { onOpenChange } = setup(undefined, change);
    fireEvent.change(amount(), { target: { value: "200000000" } });
    fireEvent.change(reason(), { target: { value: "Rare collection" } });
    fireEvent.click(save());
    await waitFor(() => expect(handle).toHaveBeenCalled());
    expect(handle.mock.calls[0]).toEqual([
      expect.objectContaining({ errorCode: STAFF_STEP_UP_REQUIRED }),
      "change this ceiling",
    ]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByTestId("step-up-dialog")).toBeInTheDocument();
  });
});
