import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog, DialogClose } from "./dialog.js";

describe("Dialog", () => {
  it("shows the title and a Close button in its header", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Rename sale">
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Rename sale" });
    expect(dialog.className).toContain("md:max-w-[520px]");
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("takes a larger width by size, ahead of wide", () => {
    render(
      <Dialog open onOpenChange={() => {}} title="Quick look" wide size="xl">
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByRole("dialog").className).toContain("md:max-w-[768px]");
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
    expect(dialog.className).toContain("md:max-w-[1024px]");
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
  describe('placement="full"', () => {
    it("covers the screen on the canvas colour, with no dimmer, handle or header", () => {
      render(
        <Dialog open onOpenChange={() => {}} title="Evening sky, images" placement="full">
          <p>Stage</p>
        </Dialog>,
      );
      const dialog = screen.getByRole("dialog", { name: "Evening sky, images" });
      expect(dialog).toHaveAttribute("data-placement", "full");
      for (const cls of ["inset-0", "bg-lax-canvas", "rounded-none", "border-0", "max-h-none"]) {
        expect(dialog.className).toContain(cls);
      }
      for (const cls of ["rounded-lax-card", "bg-lax-raised", "inset-x-4", "md:max-w-"]) {
        expect(dialog.className).not.toContain(cls);
      }
      // Its overlay stays (Radix locks the page scroll through it) but dims nothing.
      expect(document.querySelector('[data-lax-motion="scrim"]')?.className).toContain(
        "bg-transparent",
      );
      expect(document.querySelector('[data-lax-motion="scrim"]')?.className).not.toContain(
        "bg-lax-scrim",
      );
      expect(document.querySelector("[data-grab-handle]")).toBeNull();
      expect(screen.getByRole("heading", { name: "Evening sky, images" })).toHaveClass("sr-only");
    });

    it("leaves Close to the children and keeps the body out of the tab order", () => {
      render(
        <Dialog open onOpenChange={() => {}} title="Images" placement="full">
          <DialogClose asChild>
            <button type="button">Leave</button>
          </DialogClose>
        </Dialog>,
      );
      expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
      expect(screen.getByRole("button", { name: "Leave" }).parentElement).not.toHaveAttribute(
        "tabindex",
      );
    });

    it("locks the page scroll, and closes on Escape", () => {
      const onOpenChange = vi.fn();
      render(
        <Dialog open onOpenChange={onOpenChange} title="Images" placement="full">
          <p>Stage</p>
        </Dialog>,
      );
      expect(document.body).toHaveAttribute("data-scroll-locked");
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });
});
