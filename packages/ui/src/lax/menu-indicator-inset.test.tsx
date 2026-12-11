import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LaxDensityProvider } from "./density.js";
import type { LaxDensity } from "./density.js";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "./menu.js";

function OpenMenu({ density }: { density: LaxDensity }) {
  return (
    <div data-lax-density={density}>
      <LaxDensityProvider density={density}>
        <Menu defaultOpen>
          <MenuTrigger>Open</MenuTrigger>
          <MenuContent>
            <MenuItem>Plain</MenuItem>
            <MenuCheckboxItem checked>Check</MenuCheckboxItem>
            <MenuRadioGroup value="a">
              <MenuRadioItem value="a">Radio</MenuRadioItem>
            </MenuRadioGroup>
          </MenuContent>
        </Menu>
      </LaxDensityProvider>
    </div>
  );
}

describe("menu indicator items keep their start inset", () => {
  it.each(["staff", "client"] as const)("at %s density", (density) => {
    render(<OpenMenu density={density} />);
    // `pl-8!` is important, so it outranks the client density's `px-3`, which sits under a variant.
    for (const name of ["Check", "Radio"]) {
      const item = screen.getByText(name).closest("[role^='menuitem']");
      expect(item?.className.split(/\s+/)).toContain("pl-8!");
    }
    const plain = screen.getByText("Plain").closest("[role='menuitem']");
    expect(plain?.className.split(/\s+/)).not.toContain("pl-8!");
  });
});
