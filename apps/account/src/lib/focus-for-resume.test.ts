// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { focusForResume } from "./focus-for-resume";

describe("focusForResume", () => {
  it("focuses without the browser's own scroll, then centres the control", () => {
    const button = document.createElement("button");
    document.body.append(button);
    const focus = vi.spyOn(button, "focus");
    const scrollIntoView = vi.fn();
    button.scrollIntoView = scrollIntoView;
    focusForResume(button);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "auto" });
    expect(document.activeElement).toBe(button);
  });

  it("does nothing without an element", () => {
    expect(() => focusForResume(null)).not.toThrow();
  });
});
