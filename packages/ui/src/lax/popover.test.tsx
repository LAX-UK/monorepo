import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { LaxDensityProvider } from "./density.js";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "./popover.js";

function Example({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <Popover {...(onOpenChange ? { onOpenChange } : {})}>
      <PopoverTrigger asChild>
        <button type="button">About this sale</button>
      </PopoverTrigger>
      <PopoverContent aria-label="About this sale">
        <p>Bidding closes at 14:00.</p>
        <PopoverClose asChild>
          <button type="button">Got it</button>
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}

describe("Popover", () => {
  it("is closed until the trigger is pressed, and the trigger says so", () => {
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "About this sale" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Bidding closes at 14:00.")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Bidding closes at 14:00.")).toBeInTheDocument();
  });

  it("is a named dialog, non-modal, with the kit's layer, motion and surface", () => {
    render(
      <LaxDensityProvider density="client">
        <Popover defaultOpen>
          <PopoverTrigger>t</PopoverTrigger>
          <PopoverContent aria-label="Details">body</PopoverContent>
        </Popover>
      </LaxDensityProvider>,
    );
    const panel = screen.getByRole("dialog", { name: "Details" });
    expect(panel).toHaveAttribute("data-slot", "popover-content");
    expect(panel).toHaveAttribute("data-lax-motion", "float");
    expect(panel).toHaveAttribute("data-lax-ui");
    expect(panel).toHaveAttribute("data-lax-density", "client");
    for (const c of ["bg-lax-raised", "border-lax-line", "text-lax-fg", "shadow-lax-md"]) {
      expect(panel.className).toContain(c);
    }
    expect(panel.className).not.toMatch(/animate-in|fade-in-0|zoom-in-95|slide-in-from/);
    // Non-modal: the page behind is not hidden from assistive technology.
    expect(screen.getByRole("button", { name: "t" })).toBeVisible();
  });

  it("moves focus into the panel and returns it to the trigger on Escape", async () => {
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole("button", { name: "About this sale" });
    fireEvent.click(trigger);
    expect(screen.getByRole("button", { name: "Got it" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes from a PopoverClose button", () => {
    render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: "About this sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("takes a width from className and never outgrows the screen", () => {
    render(
      <Popover defaultOpen>
        <PopoverTrigger>t</PopoverTrigger>
        <PopoverContent aria-label="Wide" className="w-96">
          body
        </PopoverContent>
      </Popover>,
    );
    const cls = screen.getByRole("dialog").className;
    expect(cls).toContain("w-96");
    expect(cls).not.toContain("w-72");
    expect(cls).toContain("max-w-[calc(100vw-2rem)]");
  });

  it("has no axe violations open", async () => {
    const { container } = render(
      <Popover defaultOpen>
        <PopoverTrigger>About</PopoverTrigger>
        <PopoverContent aria-label="About">body</PopoverContent>
      </Popover>,
    );
    expect(await axeViolations(document.body)).toEqual([]);
    expect(container).toBeTruthy();
  });
});
