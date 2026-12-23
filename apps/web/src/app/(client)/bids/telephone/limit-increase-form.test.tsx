import { LIMIT_INCREASE_ERRORS } from "@/lib/telephone/limit-increase-input";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LimitIncreaseForm } from "./limit-increase-form";

function renderForm(onRequest = vi.fn().mockResolvedValue(true)) {
  render(
    <LimitIncreaseForm
      currentMax="10000.00"
      currentMaxLabel="£10,000.00"
      pending={false}
      onRequest={onRequest}
    />,
  );
  return { onRequest, input: screen.getByLabelText("New authorised maximum") };
}

describe("LimitIncreaseForm", () => {
  it("is a real form: one decimal field that Enter submits", () => {
    const { input, onRequest } = renderForm();
    expect(input.closest("form")).toHaveAttribute("novalidate");
    expect(input).toHaveAttribute("inputmode", "decimal");

    fireEvent.change(input, { target: { value: "12500" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(onRequest).toHaveBeenCalledWith(1_250_000);
  });

  it("shows an invalid amount inline, linked to the field, with focus back on it", () => {
    const { input, onRequest } = renderForm();
    fireEvent.change(input, { target: { value: "lots" } });
    fireEvent.click(screen.getByRole("button", { name: "Request increase" }));

    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(LIMIT_INCREASE_ERRORS.invalid);
    expect(input).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(LIMIT_INCREASE_ERRORS.invalid);
    // One field: the inline error only, no summary.
    expect(screen.queryByText("There is a problem")).not.toBeInTheDocument();
    expect(onRequest).not.toHaveBeenCalled();
  });

  it("asks for more than the current maximum", () => {
    const { input } = renderForm();
    fireEvent.change(input, { target: { value: "9000" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    expect(input).toHaveAccessibleDescription(
      "Enter an amount above your current maximum of £10,000.00",
    );
  });

  it("clears the error as the amount changes and empties the field once requested", async () => {
    const { input } = renderForm();
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(input).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(input, { target: { value: "15000" } });
    expect(input).not.toHaveAttribute("aria-invalid");

    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("keeps the amount when the request fails", async () => {
    const { input, onRequest } = renderForm(vi.fn().mockResolvedValue(false));
    fireEvent.change(input, { target: { value: "15000" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    await waitFor(() => expect(onRequest).toHaveBeenCalled());
    expect(input).toHaveValue("15000");
  });
});
