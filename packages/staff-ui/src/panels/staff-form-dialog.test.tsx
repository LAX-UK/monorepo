import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StaffFormDialog } from "./staff-form-dialog.js";

function renderForm(pending = false, submitDisabled?: boolean) {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <StaffFormDialog
      open
      onOpenChange={onOpenChange}
      title="Can't deliver Lot 42?"
      submitLabel="Decline and email the buyer"
      tone="danger"
      pending={pending}
      {...(submitDisabled === undefined ? {} : { submitDisabled })}
      onSubmit={onSubmit}
    >
      <label>
        Reason
        <input name="reason" />
      </label>
    </StaffFormDialog>,
  );
  return { onSubmit, onOpenChange };
}

describe("StaffFormDialog", () => {
  it("submits the body's form from the footer button and from Enter in a field", () => {
    const { onSubmit } = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Decline and email the buyer" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.submit(screen.getByRole("form", { name: "Can't deliver Lot 42?" }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("cannot be cancelled or submitted again while a decision is on its way", () => {
    const { onSubmit, onOpenChange } = renderForm(true);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.submit(screen.getByRole("form", { name: "Can't deliver Lot 42?" }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("refuses to submit while submitDisabled, from the button and from Enter in a field", () => {
    const { onSubmit } = renderForm(false, true);
    const submit = screen.getByRole("button", { name: "Decline and email the buyer" });
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    fireEvent.submit(screen.getByRole("form", { name: "Can't deliver Lot 42?" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("says why the submit button is disabled when it is given a reason", () => {
    const onSubmit = vi.fn();
    render(
      <StaffFormDialog
        open
        onOpenChange={vi.fn()}
        title="Review"
        submitLabel="Confirm and release"
        pending={false}
        submitDisabled
        submitDisabledReason="Add up the three parts first"
        onSubmit={onSubmit}
      >
        <input aria-label="Part" />
      </StaffFormDialog>,
    );
    const submit = screen.getByRole("button", { name: /Confirm and release/ });
    fireEvent.click(submit);
    fireEvent.submit(screen.getByRole("form", { name: "Review" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(submit).toHaveAttribute("aria-disabled", "true");
    fireEvent.focus(submit);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Add up the three parts first");
  });
});
