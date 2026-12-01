import { ConfirmDialog } from "@/components/dashboard/confirm-dialog";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

function renderDialog(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Delete this draft?"
      body="It cannot be restored."
      confirmLabel="Delete draft"
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onConfirm, onOpenChange };
}

describe("ConfirmDialog", () => {
  it("is a dialog named by its title and described by its body", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: "Delete this draft?" });
    expect(dialog).toHaveAccessibleDescription("It cannot be restored.");
  });

  it("confirms with the danger button and cancels with the secondary one", () => {
    const { onConfirm, onOpenChange } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows progress, blocks repeat presses and keeps Cancel off while working", () => {
    const { onConfirm } = renderDialog({ loading: true, loadingLabel: "Deleting…" });
    const confirm = screen.getByRole("button", { name: "Deleting…" });
    expect(confirm).toHaveAttribute("aria-busy", "true");
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("uses the labels it is given", () => {
    renderDialog({ cancelLabel: "Keep it", tone: "warning" });
    expect(screen.getByRole("button", { name: "Keep it" })).toBeInTheDocument();
  });
});
