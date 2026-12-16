import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Combobox } from "./combobox.js";
import { DateInput } from "./date-input.js";
import { Drawer, DrawerTitle } from "./drawer.js";

const original = window.matchMedia;
function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: desktop && query === "(min-width: 768px)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}
afterEach(() => {
  window.matchMedia = original;
});

const options = [
  { value: "gb", label: "United Kingdom" },
  { value: "fr", label: "France" },
];

function ComboHarness() {
  const [value, setValue] = useState("");
  return <Combobox aria-label="Country" value={value} onValueChange={setValue} options={options} />;
}
function DateHarness() {
  const [value, setValue] = useState<string | null>(null);
  return <DateInput aria-label="Closing date" value={value} onValueChange={setValue} />;
}

describe("Drawer side=bottom", () => {
  it("is a titled dialog on the bottom edge with a Close button", () => {
    const onOpenChange = vi.fn();
    render(
      <Drawer
        open
        onOpenChange={onOpenChange}
        side="bottom"
        header={<DrawerTitle>Pick one</DrawerTitle>}
      >
        <p>Body</p>
      </Drawer>,
    );
    const dialog = screen.getByRole("dialog", { name: "Pick one" });
    expect(dialog).toHaveAttribute("data-side", "bottom");
    expect(dialog).toHaveAttribute("data-lax-motion", "sheet");
    expect(dialog).toHaveAttribute("data-lenis-prevent");
    expect(dialog.className).toContain("max-h-[85dvh]");
    expect(dialog.querySelector("[data-slot=drawer-handle]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe.each([
  ["Combobox", ComboHarness, "combobox", "Country"],
  ["DateInput", DateHarness, "button", "Choose from a calendar"],
] as const)("%s responsive panel", (_name, Harness, role, label) => {
  it("opens an anchored popover from md up, with aria-controls on it", async () => {
    setViewport(true);
    render(<Harness />);
    const trigger = await screen.findByRole(role, { name: label });
    await waitFor(() => expect(trigger).not.toBeDisabled());
    fireEvent.click(trigger);
    const controls = trigger.getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    const panel = document.getElementById(controls as string);
    expect(panel).not.toBeNull();
    expect(panel).not.toHaveAttribute("data-lax-motion", "sheet");
    expect(document.querySelector('[data-lax-motion="sheet"]')).toBeNull();
  });

  it("opens one bottom drawer below md, with aria-controls on it and focus back on close", async () => {
    setViewport(false);
    render(<Harness />);
    const trigger = await screen.findByRole(role, { name: label });
    await waitFor(() => expect(trigger).not.toBeDisabled());
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("data-side", "bottom");
    expect(dialog).toHaveAttribute("data-lax-motion", "sheet");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(trigger.getAttribute("aria-controls")).toBe(dialog.id);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe("Combobox in the bottom drawer", () => {
  it("chooses an option and closes", async () => {
    setViewport(false);
    render(<ComboHarness />);
    const trigger = await screen.findByRole("combobox", { name: "Country" });
    await waitFor(() => expect(trigger).not.toBeDisabled());
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText("France"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveTextContent("France");
  });
});
