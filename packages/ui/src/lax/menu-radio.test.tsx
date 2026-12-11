import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { LaxDensityProvider } from "./density.js";
import type { LaxDensity } from "./density.js";
import {
  Menu,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "./menu.js";

function ThemeMenu({
  density = "staff",
  onValueChange,
}: {
  density?: LaxDensity;
  onValueChange?: (value: string) => void;
}) {
  const [theme, setTheme] = React.useState("system");
  return (
    <div data-lax-density={density}>
      <LaxDensityProvider density={density}>
        <Menu>
          <MenuTrigger>Account</MenuTrigger>
          <MenuContent>
            <MenuLabel>Theme</MenuLabel>
            <MenuRadioGroup
              aria-label="Theme"
              value={theme}
              onValueChange={(next) => {
                setTheme(next);
                onValueChange?.(next);
              }}
            >
              <MenuRadioItem value="light">Light</MenuRadioItem>
              <MenuRadioItem value="dark">Dark</MenuRadioItem>
              <MenuRadioItem value="system">System</MenuRadioItem>
            </MenuRadioGroup>
            <MenuSeparator />
          </MenuContent>
        </Menu>
      </LaxDensityProvider>
    </div>
  );
}

function openMenu() {
  const trigger = screen.getByRole("button", { name: "Account" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
}

describe("Menu radio items", () => {
  it.each(["staff", "client"] as const)(
    "show the chosen item with a dot at %s density",
    async (density) => {
      render(<ThemeMenu density={density} />);
      openMenu();
      const system = await screen.findByRole("menuitemradio", { name: "System" });
      expect(system).toHaveAttribute("aria-checked", "true");
      expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      // The dot is drawn only on the chosen item, in the item's text colour.
      const dots = document.querySelectorAll("[role='menuitemradio'] svg");
      expect(dots).toHaveLength(1);
      expect(system.contains(dots[0] as Element)).toBe(true);
      expect(dots[0]?.getAttribute("class")).toContain("fill-current");
      // And every item keeps the 32px inset the dot sits in.
      for (const item of screen.getAllByRole("menuitemradio")) {
        expect(item.className.split(/\s+/)).toContain("pl-8!");
      }
    },
  );

  it("is a labelled group, and the arrow keys walk the choices", async () => {
    render(<ThemeMenu />);
    openMenu();
    expect(await screen.findByRole("group", { name: "Theme" })).toBeInTheDocument();
    const items = screen.getAllByRole("menuitemradio");
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0] as Element, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
    fireEvent.keyDown(items[1] as Element, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(items[2]));
    fireEvent.keyDown(items[2] as Element, { key: "ArrowUp" });
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
  });

  it("chooses with Enter or Space and closes the menu", async () => {
    const onValueChange = vi.fn();
    render(<ThemeMenu onValueChange={onValueChange} />);
    openMenu();
    const dark = await screen.findByRole("menuitemradio", { name: "Dark" });
    dark.focus();
    fireEvent.keyDown(dark, { key: "Enter" });
    expect(onValueChange).toHaveBeenLastCalledWith("dark");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    openMenu();
    expect(await screen.findByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const light = screen.getByRole("menuitemradio", { name: "Light" });
    light.focus();
    fireEvent.keyDown(light, { key: " " });
    expect(onValueChange).toHaveBeenLastCalledWith("light");
  });
});
