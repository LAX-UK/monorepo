import {
  ChangePaddleDialog,
  type PaddleChangeTarget,
} from "@/components/admin/change-paddle-dialog";
import { adminChangePaddleResultAction } from "@/lib/actions/admin";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/admin", () => ({
  adminChangePaddleResultAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

function target(overrides: Partial<PaddleChangeTarget> = {}): PaddleChangeTarget {
  return {
    registrationId: "reg-1",
    bidder: "Ada Lovelace",
    paddleNumber: 147,
    ...overrides,
  };
}

function open(paddleTarget = target()) {
  const onOpenChange = vi.fn();
  render(
    <ChangePaddleDialog saleId="sale-1" target={paddleTarget} open onOpenChange={onOpenChange} />,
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

  it("moves focus to the paddle field on a failed submit and keeps the message under it", () => {
    open();

    choose("Choose a number");
    const field = screen.getByLabelText("Paddle number");
    fireEvent.change(field, { target: { value: "12" } });
    submit();

    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(/Paddle number must be a whole number/);
    // One field: no separate summary.
    expect(screen.queryByText("There is a problem")).not.toBeInTheDocument();
  });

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

  it("moves focus to the field and announces the refusal when the number is taken", async () => {
    vi.mocked(adminChangePaddleResultAction).mockResolvedValue({
      ok: false,
      error: "Paddle number is already assigned in this sale",
      status: 409,
      errorCode: "paddle_taken",
    });
    open();

    choose("Choose a number");
    const field = screen.getByLabelText("Paddle number");
    fireEvent.change(field, { target: { value: "152" } });
    submit();

    const message = "Paddle 152 is already used in this sale. Choose another number.";
    await screen.findByText(message);
    await waitFor(() => expect(field).toHaveFocus());
    expect(field).toBeEnabled();
    expect(field).toHaveAccessibleDescription(new RegExp(message));
    expect(screen.queryByText("There is a problem")).not.toBeInTheDocument();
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
    open(target({ paddleNumber: null }));

    expect(screen.getByText("Give Ada Lovelace a paddle for this sale.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign paddle" })).toBeInTheDocument();
  });

  it("asks for no identity check: the change is always available", () => {
    open(target());

    expect(screen.getByText("Paddle 147 will not be used again in this sale.")).toBeInTheDocument();
    expect(screen.queryByText("Identity check not complete")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change paddle" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
