import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog.js";

const WIDTHS = [
  ["dense-sm", "max-w-[440px]"],
  ["dense-md", "max-w-[560px]"],
  ["dense-lg", "max-w-[960px]"],
] as const;

describe("Dialog dense sizes", () => {
  it.each(WIDTHS)("%s is %s wide, centred at every width", (size, width) => {
    render(
      <Dialog open onOpenChange={() => {}} title="Refund £20.00" size={size}>
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Refund £20.00" });
    expect(dialog.className).toContain(width);
    expect(dialog.className).toContain("w-[calc(100%-2rem)]");
    expect(dialog.className).toContain("top-1/2");
    expect(dialog.className).toContain("-translate-x-1/2");
    // Never the client dialog's bottom sheet on a phone.
    expect(dialog.className).not.toContain("inset-x-4");
    expect(dialog.querySelector("[data-grab-handle]")).toBeNull();
  });

  it("keeps the client sizes as they are", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Quick look" size="xl">
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("md:max-w-[768px]");
    expect(dialog.querySelector("[data-grab-handle]")).not.toBeNull();
  });

  it("draws the staff header, body and footer: 20px padding, 16px title, sunken footer", () => {
    render(
      <Dialog
        open
        onOpenChange={() => {}}
        title="Ban this bidder?"
        description="They will not be able to bid."
        size="dense-sm"
        footer={<button type="button">Ban bidder</button>}
      >
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Ban this bidder?" });
    expect(dialog).toHaveAccessibleDescription("They will not be able to bid.");
    const title = screen.getByText("Ban this bidder?");
    expect(title.className).toContain("text-lax-16");
    expect(title.parentElement?.className).toContain("px-5 pt-5 pb-4");
    expect(screen.getByText("They will not be able to bid.").className).toContain("text-lax-13");
    expect(screen.getByText("Body").parentElement?.className).toContain("px-5 pb-4");
    const footer = screen.getByRole("button", { name: "Ban bidder" }).parentElement;
    expect(footer?.className).toContain("bg-lax-sunken");
    expect(footer?.className).toContain("flex-col-reverse");
    expect(footer?.className).toContain("sm:justify-end");
    expect(footer?.className).toContain("px-5 py-3");
  });

  it("has no Close button; Escape closes it", () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Rename" size="dense-md">
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("reads the title as the description when there is none", () => {
    render(<Dialog open onOpenChange={() => {}} title="Discard changes?" size="dense-sm" />);
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Discard changes?");
  });

  it("puts focus where it is told, and back on the opener", async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      const field = React.useRef<HTMLInputElement>(null);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title="Why refund?"
            size="dense-md"
            initialFocusRef={field}
          >
            <input aria-label="Reason" ref={field} />
          </Dialog>
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    await waitFor(() => expect(screen.getByLabelText("Reason")).toHaveFocus());
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("opens on the first field, not on the body, when no element is named", async () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Why refund?" size="dense-md">
        <input aria-label="Reason" />
      </Dialog>,
    );
    await waitFor(() => expect(screen.getByLabelText("Reason")).toHaveFocus());
  });

  it("marks its layer for the kit's motion and density", () => {
    render(<Dialog open onOpenChange={() => {}} title="Rename" size="dense-sm" />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-lax-motion", "dialog");
    expect(dialog).toHaveAttribute("data-lax-ui");
  });
});
