import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { returnFocusTarget } from "./return-focus-target.js";

describe("returnFocusTarget", () => {
  it("returns nothing for no element or the body", () => {
    expect(returnFocusTarget(null)).toBeNull();
    expect(returnFocusTarget(document.body)).toBeNull();
  });

  it("returns the active element itself when it is not in a menu", () => {
    render(<button type="button">Open</button>);
    const button = screen.getByRole("button", { name: "Open" });
    expect(returnFocusTarget(button)).toBe(button);
  });

  it("sends a menu item back to the button that opened its menu", () => {
    render(
      <>
        <button type="button" aria-controls="m1">
          Actions
        </button>
        <div role="menu" id="m1">
          <button type="button" role="menuitem">
            Rename
          </button>
        </div>
      </>,
    );
    expect(returnFocusTarget(screen.getByRole("menuitem"))).toBe(
      screen.getByRole("button", { name: "Actions" }),
    );
  });

  it("keeps the item when nothing points at its menu", () => {
    render(
      <div role="menu" id="orphan">
        <button type="button" role="menuitem">
          Rename
        </button>
      </div>,
    );
    const item = screen.getByRole("menuitem");
    expect(returnFocusTarget(item)).toBe(item);
  });
});
