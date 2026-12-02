import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./confirm-dialog.js";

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

  it("puts rich content in the scrolling body, not inside the description paragraph", () => {
    renderDialog({
      body: (
        <div data-testid="terms">
          <p>First term.</p>
          <p>Second term.</p>
        </div>
      ),
    });
    const dialog = screen.getByRole("dialog", { name: "Delete this draft?" });
    const terms = screen.getByTestId("terms");
    expect(dialog).toContainElement(terms);
    expect(terms.closest("p")).toBeNull();
    expect(terms.parentElement).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("button", { name: "Delete draft" })).toBeInTheDocument();
  });

  it("returns focus to the main landmark when the opener is gone", async () => {
    document.body.insertAdjacentHTML("beforeend", '<main id="main-content"></main>');
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const props = {
      title: "Delete this draft?",
      body: "It cannot be restored.",
      onConfirm: vi.fn(),
      onOpenChange: vi.fn(),
    };
    const { rerender } = render(<ConfirmDialog open {...props} />);
    opener.remove();
    rerender(<ConfirmDialog open={false} {...props} />);
    await waitFor(() => expect(document.getElementById("main-content")).toHaveFocus());
    document.getElementById("main-content")?.remove();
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

  it("falls back to the default labels", () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={vi.fn()}
        title="Sure?"
        body="Really."
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Confirm" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("says Working… while loading when no loading label is given", () => {
    renderDialog({ loading: true });
    expect(screen.getByRole("button", { name: "Working…" })).toHaveAttribute("aria-busy", "true");
  });

  it("does not render a description paragraph for a rich body", () => {
    renderDialog({ body: <p>Rich body</p> });
    const dialog = screen.getByRole("dialog", { name: "Delete this draft?" });
    // The dialog falls back to its title as the description when none is given.
    expect(dialog).toHaveAccessibleDescription("Delete this draft?");
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
