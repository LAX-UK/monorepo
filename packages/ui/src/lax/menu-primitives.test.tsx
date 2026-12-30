import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as legacyMenu from "../components/ui/dropdown-menu.js";
import * as legacyTooltip from "../components/ui/tooltip.js";
import * as menu from "./menu-primitives.js";
import * as tooltip from "./tooltip-primitives.js";

describe("menu primitives", () => {
  it("are the same components the deprecated paths re-export", () => {
    for (const name of Object.keys(legacyMenu) as (keyof typeof legacyMenu)[]) {
      expect(legacyMenu[name]).toBe(menu[name]);
    }
    for (const name of Object.keys(legacyTooltip) as (keyof typeof legacyTooltip)[]) {
      expect(legacyTooltip[name]).toBe(tooltip[name]);
    }
  });

  it("draw an open menu with kit tokens and no legacy surface classes", () => {
    render(
      <menu.DropdownMenu open>
        <menu.DropdownMenuTrigger>Open</menu.DropdownMenuTrigger>
        <menu.DropdownMenuContent>
          <menu.DropdownMenuItem>Edit lot</menu.DropdownMenuItem>
        </menu.DropdownMenuContent>
      </menu.DropdownMenu>,
    );
    const content = screen.getByRole("menu");
    expect(content).toHaveClass("rounded-lax-menu", "bg-lax-raised", "border-lax-line");
    expect(content).toHaveAttribute("data-lax-motion", "float");
    expect(content.className).not.toMatch(/surface-container|outline-variant|on-surface/);
    expect(screen.getByRole("menuitem")).toHaveClass("rounded-lax-control", "text-lax-fg");
  });
});

describe("tooltip primitives", () => {
  it("draw the content on the ink surface with the tip motion hook", () => {
    render(
      <tooltip.TooltipProvider>
        <tooltip.Tooltip open>
          <tooltip.TooltipTrigger>Info</tooltip.TooltipTrigger>
          <tooltip.TooltipContent>Hint</tooltip.TooltipContent>
        </tooltip.Tooltip>
      </tooltip.TooltipProvider>,
    );
    const content = document.querySelector('[data-lax-motion="tip"]');
    expect(content).toHaveClass("bg-lax-ink", "text-lax-on-ink", "rounded-lax-badge");
    expect(content?.className).not.toMatch(/surface-container|outline-variant|on-surface/);
  });
});
