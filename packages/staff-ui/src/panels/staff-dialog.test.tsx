import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmActionDialog, StaffDialog } from "./staff-dialog.js";

function renderDialog(props: Partial<React.ComponentProps<typeof ConfirmActionDialog>> = {}) {
  const onConfirm = vi.fn();
  render(
    <ConfirmActionDialog
      open
      onOpenChange={() => {}}
      title="Refund £20.00 to Ada Lovelace?"
      description="The money goes back to the card used. This cannot be undone."
      confirmLabel="Refund £20.00"
      tone="danger"
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return onConfirm;
}

describe("StaffDialog return focus", () => {
  it("moves focus to the main landmark, not body, when the opener has unmounted", async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      const [showOpener, setShowOpener] = React.useState(true);
      return (
        <>
          <main id="main-content">
            {showOpener ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(true);
                }}
              >
                Open
              </button>
            ) : null}
          </main>
          <StaffDialog open={open} onOpenChange={setOpen} title="Delete draft">
            <button type="button" onClick={() => setShowOpener(false)}>
              Remove opener
            </button>
          </StaffDialog>
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: "Remove opener" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.getElementById("main-content")).toHaveFocus());
  });
});

describe("StaffDialog", () => {
  it("scrolls a tall body and keeps the actions outside it", () => {
    render(
      <StaffDialog
        open
        onOpenChange={() => {}}
        title="Invite people"
        footer={<button type="button">Send</button>}
      >
        <p>Long form</p>
      </StaffDialog>,
    );
    const body = screen.getByText("Long form").parentElement?.parentElement;
    expect(body).toHaveClass("overflow-y-auto");
    expect(body).not.toContainElement(screen.getByRole("button", { name: "Send" }));
  });
});

describe("ConfirmActionDialog", () => {
  it("starts on Cancel, so Enter never confirms by accident", async () => {
    renderDialog();
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
  });

  it("asks for a reason, says what is missing, and passes it on", async () => {
    const onConfirm = renderDialog({
      reason: { label: "Reason for the refund", minLength: 10 },
    });
    const field = screen.getByLabelText("Reason for the refund");
    // Cancel keeps the first focus even with a field to fill.
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());

    fireEvent.click(screen.getByRole("button", { name: "Refund £20.00" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a reason of at least 10 characters.")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(field, { target: { value: "  Damaged in transit  " } });
    expect(screen.queryByText("Enter a reason of at least 10 characters.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refund £20.00" }));
    expect(onConfirm).toHaveBeenCalledWith({ reason: "Damaged in transit" });
  });

  it("takes a one-line answer in a single-line field, with its own message when empty", async () => {
    const onConfirm = renderDialog({
      title: "Mark £85.00 to Ada Lovelace as paid?",
      confirmLabel: "Mark £85.00 paid",
      tone: "default",
      reason: {
        label: "Transfer reference",
        singleLine: true,
        missingMessage: "Enter the reference from the transfer.",
      },
    });
    const field = screen.getByLabelText("Transfer reference");
    expect(field.tagName).toBe("INPUT");
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());

    fireEvent.keyDown(field, { key: "Enter" });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText("Enter the reference from the transfer.")).toBeInTheDocument();

    fireEvent.change(field, { target: { value: " BACS-20441 " } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onConfirm).toHaveBeenCalledWith({ reason: "BACS-20441" });
  });

  it("keeps the confirm button primary weight in every tone, coloured by tone", () => {
    const confirmClasses = (tone: "default" | "danger" | "warning") => {
      const { unmount } = render(
        <ConfirmActionDialog
          open
          onOpenChange={() => {}}
          title="Pause payouts?"
          description="Resume at any time."
          confirmLabel="Pause payouts"
          tone={tone}
          onConfirm={() => {}}
        />,
      );
      const classes = screen.getByRole("button", { name: "Pause payouts" }).className.split(" ");
      unmount();
      return classes;
    };

    const warning = confirmClasses("warning");
    expect(warning).toContain("bg-lax-warning-solid");
    expect(warning).toContain("text-lax-on-warning");
    expect(warning).toContain("hover:bg-lax-warning-solid-hover");
    expect(warning).toContain("active:bg-lax-warning-solid-pressed");
    // Disabled keeps the shared grey pair, as for the other tones.
    expect(warning).toContain("disabled:bg-lax-line");
    expect(warning).not.toContain("bg-lax-ink");
    expect(warning).not.toContain("bg-lax-danger-solid");

    const neutral = confirmClasses("default");
    expect(neutral).toContain("bg-lax-ink");
    expect(neutral.some((name) => name.includes("warning"))).toBe(false);

    const danger = confirmClasses("danger");
    expect(danger).toContain("bg-lax-danger-solid");
    expect(danger.some((name) => name.includes("warning"))).toBe(false);
  });

  it("confirms, disables and loads in the warning tone like the others", () => {
    const onConfirm = renderDialog({ tone: "warning", confirmLabel: "Pause payouts" });
    const confirm = screen.getByRole("button", { name: "Pause payouts" });
    expect(confirm).toBeEnabled();
    expect(confirm).not.toHaveAttribute("aria-busy");
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith({ reason: "" });
  });

  it("blocks the confirm and marks it busy while loading in the warning tone", () => {
    const onConfirm = renderDialog({
      tone: "warning",
      confirmLabel: "Pause payouts",
      loading: true,
    });
    const confirm = screen.getByRole("button", { name: "Pause payouts" });
    expect(confirm).toHaveAttribute("aria-busy", "true");
    expect(confirm.className.split(" ")).toContain("bg-lax-warning-solid");
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the confirm disabled in the warning tone while an acknowledgement is pending", () => {
    const onConfirm = renderDialog({ tone: "warning", confirmDisabled: true });
    const confirm = screen.getByRole("button", { name: "Refund £20.00" });
    expect(confirm).toBeDisabled();
    expect(confirm.className.split(" ")).toContain("bg-lax-warning-solid");
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps the confirm disabled while an acknowledgement is pending", () => {
    const onConfirm = renderDialog({ tone: "default", confirmDisabled: true });
    const confirm = screen.getByRole("button", { name: "Refund £20.00" });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("keeps a catastrophic action disabled until the reference is typed exactly", () => {
    const onConfirm = renderDialog({
      title: "Delete sale LAX-10432?",
      confirmLabel: "Delete sale",
      typedConfirmation: "LAX-10432",
    });
    const confirm = screen.getByRole("button", { name: "Delete sale" });
    const field = screen.getByLabelText(/Type LAX-10432 to confirm/);
    expect(confirm).toBeDisabled();
    fireEvent.change(field, { target: { value: "lax-10432" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(field, { target: { value: "LAX-10432" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith({ reason: "" });
  });
});
