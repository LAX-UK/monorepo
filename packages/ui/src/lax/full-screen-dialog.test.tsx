import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DialogClose } from "./dialog.js";
import { FullScreenDialog } from "./full-screen-dialog.js";

describe("FullScreenDialog", () => {
  it("covers the screen on the canvas colour, with no dimmer, handle or header", () => {
    render(
      <FullScreenDialog open onOpenChange={() => {}} title="Evening sky, images">
        <p>Stage</p>
      </FullScreenDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Evening sky, images" });
    expect(dialog).toHaveAttribute("data-placement", "full");
    for (const cls of ["inset-0", "bg-lax-canvas"]) expect(dialog.className).toContain(cls);
    for (const cls of ["rounded-lax-card", "bg-lax-raised", "inset-x-4", "md:max-w-"]) {
      expect(dialog.className).not.toContain(cls);
    }
    // Its overlay stays (Radix locks the page scroll through it) but dims nothing.
    const scrim = document.querySelector('[data-lax-motion="scrim"]');
    expect(scrim?.className).toContain("bg-transparent");
    expect(scrim?.className).not.toContain("bg-lax-scrim");
    expect(document.querySelector("[data-grab-handle]")).toBeNull();
    expect(screen.getByRole("heading", { name: "Evening sky, images" })).toHaveClass("sr-only");
  });

  it("leaves Close to the children and keeps the body out of the tab order", () => {
    render(
      <FullScreenDialog open onOpenChange={() => {}} title="Images">
        <DialogClose asChild>
          <button type="button">Leave</button>
        </DialogClose>
      </FullScreenDialog>,
    );
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("button", { name: "Leave" }).parentElement).not.toHaveAttribute(
      "tabindex",
    );
  });

  it("locks the page scroll, and closes on Escape", () => {
    const onOpenChange = vi.fn();
    render(
      <FullScreenDialog open onOpenChange={onOpenChange} title="Images">
        <p>Stage</p>
      </FullScreenDialog>,
    );
    expect(document.body).toHaveAttribute("data-scroll-locked");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("can leave out the description so the name is not read twice", () => {
    const { rerender } = render(
      <FullScreenDialog open onOpenChange={() => {}} title="Images">
        <p>Stage</p>
      </FullScreenDialog>,
    );
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Images");
    rerender(
      <FullScreenDialog open onOpenChange={() => {}} title="Images" description={null}>
        <p>Stage</p>
      </FullScreenDialog>,
    );
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-describedby");
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Images");
  });

  it("hands key presses from anywhere inside to onKeyDown", () => {
    const onKeyDown = vi.fn();
    render(
      <FullScreenDialog open onOpenChange={() => {}} title="Images" onKeyDown={onKeyDown}>
        <button type="button">Inner</button>
      </FullScreenDialog>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Inner" }), { key: "ArrowRight" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });
});
