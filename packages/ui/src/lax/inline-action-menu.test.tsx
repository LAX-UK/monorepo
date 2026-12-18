import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test/axe.js";
import { InlineActionMenu, type InlineActionMenuItem } from "./inline-action-menu.js";

function open(name = "Actions for Lot 12") {
  const trigger = screen.getByRole("button", { name });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
  return trigger;
}

const items = (onEdit = vi.fn(), onRemove = vi.fn()): InlineActionMenuItem[] => [
  { type: "item", label: "Edit", onSelect: onEdit },
  { type: "item", label: "Share", onSelect: vi.fn(), disabled: true },
  { type: "separator" },
  { type: "item", label: "Remove", onSelect: onRemove, destructive: true },
];

describe("InlineActionMenu", () => {
  it("is a named icon button that is at least 44px square and opens a menu", () => {
    render(<InlineActionMenu label="Actions for Lot 12" items={items()} />);
    const trigger = screen.getByRole("button", { name: "Actions for Lot 12" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger.className).toContain("size-lax-control-lg");
    expect(trigger.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    open();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getAllByRole("menuitem").map((el) => el.textContent)).toEqual([
      "Edit",
      "Share",
      "Remove",
    ]);
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  it("is built on the lax Menu: non-modal, with the kit's layer and motion", () => {
    render(<InlineActionMenu label="Actions for Lot 12" items={items()} />);
    open();
    const menu = screen.getByRole("menu");
    expect(menu).toHaveAttribute("data-lax-ui");
    expect(menu).toHaveAttribute("data-lax-motion", "float");
    expect(menu.className).toContain("bg-lax-raised");
    expect(screen.getByRole("button", { name: "Actions for Lot 12" })).toBeVisible();
  });

  it("moves with the arrow keys and skips a disabled item", async () => {
    render(<InlineActionMenu label="Actions for Lot 12" items={items()} />);
    open();
    const [edit, share, remove] = screen.getAllByRole("menuitem");
    expect(share).toHaveAttribute("aria-disabled", "true");
    await waitFor(() => expect(edit).toHaveFocus());
    fireEvent.keyDown(edit as HTMLElement, { key: "ArrowDown" });
    await waitFor(() => expect(remove).toHaveFocus());
  });

  it("closes, then runs the chosen item on the next frame", () => {
    vi.useFakeTimers();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    const onEdit = vi.fn();
    render(<InlineActionMenu label="Actions for Lot 12" items={items(onEdit)} />);
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
    act(() => {
      for (const frame of frames) frame(0);
    });
    expect(onEdit).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("does not run a disabled item", () => {
    const onShare = vi.fn();
    render(
      <InlineActionMenu
        label="Actions for Lot 12"
        items={[{ type: "item", label: "Share", onSelect: onShare, disabled: true }]}
      />,
    );
    open();
    fireEvent.click(screen.getByRole("menuitem", { name: "Share" }));
    expect(onShare).not.toHaveBeenCalled();
  });

  it("draws a destructive item in the danger tone and says why an item is disabled", () => {
    render(
      <InlineActionMenu
        label="Actions for Lot 12"
        items={[
          {
            type: "item",
            label: "Withdraw",
            onSelect: vi.fn(),
            disabledReason: "Bidding has started",
          },
          { type: "item", label: "Remove", onSelect: vi.fn(), destructive: true },
        ]}
      />,
    );
    open();
    expect(screen.getByRole("menuitem", { name: /Remove/ }).className).toContain("text-lax-danger");
    const withdraw = screen.getByRole("menuitem", { name: /Withdraw/ });
    expect(withdraw).toHaveAttribute("aria-disabled", "true");
    expect(withdraw).toHaveTextContent("Bidding has started");
  });

  it("closes on Escape and returns focus to its button", async () => {
    render(<InlineActionMenu label="Actions for Lot 12" items={items()} />);
    const trigger = open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("has no axe violations open", async () => {
    render(<InlineActionMenu label="Actions for Lot 12" items={items()} />);
    open();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
