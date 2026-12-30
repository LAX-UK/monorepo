import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog.js";

describe("Dialog", () => {
  it("shows the title and a Close button in its header", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Rename sale">
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Rename sale" });
    expect(dialog.className).toContain("md:max-w-lax-dialog-default");
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("takes a larger width by size, ahead of wide", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Quick look" wide size="xl">
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByRole("dialog").className).toContain("md:max-w-lax-dialog-xl");
  });

  it("lets the children fill it when bleed, reading the title aloud only", () => {
    render(
      <Dialog
        open
        onOpenChange={() => {}}
        title="Have something to sell?"
        description="Tell us a little."
        size="2xl"
        bleed
      >
        <div data-testid="layout">Image and text</div>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Have something to sell?" });
    expect(dialog).toHaveAccessibleDescription("Tell us a little.");
    expect(dialog.className).toContain("md:max-w-lax-dialog-2xl");
    expect(screen.getByText("Have something to sell?")).toHaveClass("sr-only");
    expect(screen.getByTestId("layout").parentElement?.className).not.toContain("px-4");
    // Over a photo the Close control is the 44px kit button on its own surface.
    expect(screen.getByRole("button", { name: "Close" }).className).toContain(
      "size-lax-control-lg",
    );
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("closes from the Close button and from Escape", () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Rename sale" bleed>
        <p>Body</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("returns focus to the control that opened it", async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Dialog open={open} onOpenChange={setOpen} title="Rename sale" bleed>
            <p>Body</p>
          </Dialog>
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
