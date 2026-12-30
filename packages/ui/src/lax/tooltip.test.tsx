import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LaxDensityProvider } from "./density.js";
import { ReasonTooltip, Tooltip, TooltipProvider } from "./tooltip.js";

function open(trigger: HTMLElement) {
  act(() => trigger.focus());
}

describe("Tooltip", () => {
  it("stays closed until the trigger is focused", () => {
    render(
      <TooltipProvider>
        <Tooltip label="Delete lot">
          <button type="button" aria-label="Delete">
            x
          </button>
        </Tooltip>
      </TooltipProvider>,
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
    open(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Delete lot");
  });

  it("describes its trigger while open", () => {
    render(
      <TooltipProvider>
        <Tooltip label="Delete lot">
          <button type="button">x</button>
        </Tooltip>
      </TooltipProvider>,
    );
    const trigger = screen.getByRole("button");
    open(trigger);
    expect(trigger).toHaveAttribute("aria-describedby");
    expect(trigger).toHaveAttribute("data-state", expect.stringMatching(/open/));
  });

  it("closes on Escape and when focus leaves, keeping focus on the trigger", () => {
    render(
      <TooltipProvider>
        <Tooltip label="Delete lot">
          <button type="button">x</button>
        </Tooltip>
      </TooltipProvider>,
    );
    const trigger = screen.getByRole("button");
    open(trigger);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("closes when the trigger loses focus", () => {
    render(
      <TooltipProvider>
        <Tooltip label="Delete lot">
          <button type="button">x</button>
        </Tooltip>
      </TooltipProvider>,
    );
    const trigger = screen.getByRole("button");
    open(trigger);
    act(() => trigger.blur());
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows a shortcut after the label", () => {
    render(
      <TooltipProvider>
        <Tooltip label="Save" shortcut="⌘S">
          <button type="button">x</button>
        </Tooltip>
      </TooltipProvider>,
    );
    open(screen.getByRole("button"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Save⌘S");
  });

  it("wraps a sentence at 320px when multiline", () => {
    render(
      <TooltipProvider>
        <Tooltip label="A long sentence" multiline>
          <button type="button">x</button>
        </Tooltip>
      </TooltipProvider>,
    );
    open(screen.getByRole("button"));
    const content = document.querySelector('[data-lax-motion="tip"]');
    expect(content).toHaveClass("max-w-80", "text-pretty");
  });

  it("is hidden from assistive technology when decorative", () => {
    render(
      <TooltipProvider>
        <Tooltip label="Long name in full" decorative>
          <button type="button">Long na…</button>
        </Tooltip>
      </TooltipProvider>,
    );
    open(screen.getByRole("button"));
    const content = document.querySelector('[data-lax-motion="tip"]');
    expect(content).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("takes the layer attributes, with the density of where it was opened", () => {
    render(
      <LaxDensityProvider density="client">
        <TooltipProvider>
          <Tooltip label="Hi" side="top">
            <button type="button">x</button>
          </Tooltip>
        </TooltipProvider>
      </LaxDensityProvider>,
    );
    open(screen.getByRole("button"));
    const content = document.querySelector('[data-lax-motion="tip"]');
    expect(content).toHaveAttribute("data-lax-ui");
    expect(content).toHaveAttribute("data-lax-density", "client");
    expect(content).toHaveAttribute("data-side", "top");
  });
});

describe("ReasonTooltip", () => {
  it("works without a shell provider and shows the reason on focus", () => {
    render(
      <ReasonTooltip reason="Add a title first">
        <button type="button" aria-disabled>
          Publish
        </button>
      </ReasonTooltip>,
    );
    expect(screen.queryByRole("tooltip")).toBeNull();
    open(screen.getByRole("button", { name: "Publish" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Add a title first");
  });

  it("opens above by default and can be moved", () => {
    render(
      <ReasonTooltip reason="Why">
        <button type="button">x</button>
      </ReasonTooltip>,
    );
    open(screen.getByRole("button"));
    expect(document.querySelector('[data-lax-motion="tip"]')).toHaveAttribute("data-side", "top");
  });

  it("opens on the side it is given", () => {
    render(
      <ReasonTooltip reason="Why" side="right">
        <button type="button">x</button>
      </ReasonTooltip>,
    );
    open(screen.getByRole("button"));
    expect(document.querySelector('[data-lax-motion="tip"]')).toHaveAttribute("data-side", "right");
  });
});
