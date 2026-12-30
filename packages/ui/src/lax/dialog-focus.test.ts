import { describe, expect, it, vi } from "vitest";
import { openAutoFocusProps } from "./dialog-focus.js";

describe("openAutoFocusProps", () => {
  it("is empty when no element is named, so Radix keeps its default", () => {
    expect(openAutoFocusProps(undefined)).toEqual({});
  });

  it("focuses the named element and stops Radix's own focus move", () => {
    const input = document.createElement("input");
    document.body.append(input);
    const event = new Event("focus", { cancelable: true });
    openAutoFocusProps({ current: input }).onOpenAutoFocus?.(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("leaves the default alone while the ref is still empty", () => {
    const event = new Event("focus", { cancelable: true });
    const preventDefault = vi.spyOn(event, "preventDefault");
    openAutoFocusProps({ current: null }).onOpenAutoFocus?.(event);
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
