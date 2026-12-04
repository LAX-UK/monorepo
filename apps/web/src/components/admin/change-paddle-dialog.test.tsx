import { ChangePaddleDialog } from "@/components/admin/change-paddle-dialog";
import { adminChangePaddleResultAction } from "@/lib/actions/admin";
import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/admin", () => ({
  adminChangePaddleResultAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

function row(overrides: Partial<AdminSaleRegistrationRow> = {}): AdminSaleRegistrationRow {
  return {
    id: "reg-1",
    saleId: "sale-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    status: "approved",
    requestedAt: "2026-06-01T10:00:00.000Z",
    decidedAt: null,
    decidedByUserId: null,
    bidLimit: null,
    paddleNumber: 147,
    checkedInAt: null,
    kycStatus: "approved",
    laxNotes: null,
    rejectionReason: null,
    userEmail: "ada@example.com",
    userName: "Ada Lovelace",
    buyerLegalEntityDisplayName: "Ada Lovelace",
    memberRole: null,
    ...overrides,
  };
}

function open(registration = row()) {
  const onOpenChange = vi.fn();
  render(
    <ChangePaddleDialog saleId="sale-1" row={registration} open onOpenChange={onOpenChange} />,
  );
  return { onOpenChange };
}

const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Change paddle" }));

afterEach(() => vi.clearAllMocks());

describe("ChangePaddleDialog", () => {
  it("says the old number will not be used again", () => {
    open();

    expect(screen.getByText("Paddle 147 will not be used again in this sale.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Next free number" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Choose a number" })).toBeInTheDocument();
  });

  it("asks for the next free number when none is chosen, and reports the number given", async () => {
    vi.mocked(adminChangePaddleResultAction).mockResolvedValue({
      ok: true,
      data: { paddleNumber: 100, previousPaddleNumber: 147 },
    });
    const { onOpenChange } = open();

    submit();

    await waitFor(() =>
      expect(adminChangePaddleResultAction).toHaveBeenCalledWith({
        saleId: "sale-1",
        registrationId: "reg-1",
      }),
    );
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("sends the number typed", async () => {
    vi.mocked(adminChangePaddleResultAction).mockResolvedValue({
      ok: true,
      data: { paddleNumber: 152, previousPaddleNumber: 147 },
    });
    open();

    choose("Choose a number");
    fireEvent.change(screen.getByLabelText("Paddle number"), { target: { value: "152" } });
    submit();

    await waitFor(() =>
      expect(adminChangePaddleResultAction).toHaveBeenCalledWith({
        saleId: "sale-1",
        registrationId: "reg-1",
        paddleNumber: 152,
      }),
    );
  });

  it.each(["", "99", "100000", "15.5", "abc"])(
    "refuses %j under the field, without calling the server",
    (typed) => {
      open();

      choose("Choose a number");
      fireEvent.change(screen.getByLabelText("Paddle number"), { target: { value: typed } });
      submit();

      expect(
        screen.getByText("Paddle number must be a whole number from 100 to 99999"),
      ).toBeInTheDocument();
      expect(adminChangePaddleResultAction).not.toHaveBeenCalled();
    },
  );

  it("names the number a clash is about, under the field, and keeps the dialog open", async () => {
    vi.mocked(adminChangePaddleResultAction).mockResolvedValue({
      ok: false,
      error: "Paddle number is already assigned in this sale",
      status: 409,
      errorCode: "paddle_taken",
    });
    const { onOpenChange } = open();

    choose("Choose a number");
    fireEvent.change(screen.getByLabelText("Paddle number"), { target: { value: "152" } });
    submit();

    expect(
      await screen.findByText("Paddle 152 is already used in this sale. Choose another number."),
    ).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("shows an exhausted range as a notice", async () => {
    vi.mocked(adminChangePaddleResultAction).mockResolvedValue({
      ok: false,
      error: "Every paddle number in the range has been used in this sale",
      status: 409,
      errorCode: "paddle_numbers_exhausted",
    });
    open();

    submit();

    expect(
      await screen.findByText("Every paddle number in the range has been used in this sale."),
    ).toBeInTheDocument();
  });

  it("gives a bidder with no paddle their first one, under an Assign paddle title", () => {
    open(row({ paddleNumber: null }));

    expect(screen.getByText("Give Ada Lovelace a paddle for this sale.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign paddle" })).toBeInTheDocument();
  });

  it("holds the change back, with the reason, until the identity check is complete", () => {
    open(row({ kycStatus: "pending" }));

    expect(screen.getByText("Identity check not complete")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change paddle" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
