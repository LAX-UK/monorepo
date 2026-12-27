import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip.js";

function Example({ className, sideOffset }: { className?: string; sideOffset?: number }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger>Hover me</TooltipTrigger>
        <TooltipContent
          {...(className ? { className } : {})}
          {...(sideOffset ? { sideOffset } : {})}
        >
          Helpful text
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

describe("Tooltip (components/ui)", () => {
  it("renders nothing but the trigger until it is focused", () => {
    render(<Example />);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("button", { name: "Hover me" })).toBeInTheDocument();
  });

  it("opens on focus with the content named by role, and describes the trigger", () => {
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "Hover me" });
    act(() => trigger.focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent("Helpful text");
    expect(trigger).toHaveAttribute("aria-describedby");
  });

  it("closes on Escape", () => {
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "Hover me" });
    act(() => trigger.focus());
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("merges a className after its own and carries the motion hook", () => {
    render(<Example className="max-w-xs px-1" />);
    act(() => screen.getByRole("button").focus());
    const content = document.querySelector('[data-lax-motion="tip"]');
    expect(content).toHaveClass("max-w-xs", "px-1", "rounded-lax-badge");
    expect(content).not.toHaveClass("px-2");
  });

  it("is portalled out of the trigger's container", () => {
    const { container } = render(<Example />);
    act(() => screen.getByRole("button").focus());
    expect(container.querySelector('[data-lax-motion="tip"]')).toBeNull();
    expect(document.body.querySelector('[data-lax-motion="tip"]')).not.toBeNull();
  });
});
