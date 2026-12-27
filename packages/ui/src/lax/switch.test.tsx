import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./switch.js";

describe("Switch", () => {
  it("is a switch role named by its label, off by default", () => {
    render(<Switch aria-label="Alerts" />);
    const control = screen.getByRole("switch", { name: "Alerts" });
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(control).toHaveAttribute("data-state", "unchecked");
  });

  it("toggles on click when uncontrolled, starting from defaultChecked", () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Alerts" defaultChecked onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole("switch");
    expect(control).toHaveAttribute("aria-checked", "true");
    fireEvent.click(control);
    expect(control).toHaveAttribute("aria-checked", "false");
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
  });

  it("follows `checked` when controlled, changing only when the parent does", () => {
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <Switch aria-label="Alerts" checked={false} onCheckedChange={onCheckedChange} />,
    );
    const control = screen.getByRole("switch");
    fireEvent.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(control).toHaveAttribute("aria-checked", "false");
    rerender(<Switch aria-label="Alerts" checked onCheckedChange={onCheckedChange} />);
    expect(control).toHaveAttribute("aria-checked", "true");
  });

  it("can be focused and toggled from the keyboard (a button's Space press is a click)", () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <Switch aria-label="Alerts" checked={on} onCheckedChange={setOn} />;
    }
    render(<Harness />);
    const control = screen.getByRole("switch");
    act(() => control.focus());
    expect(control).toHaveFocus();
    fireEvent.click(control); // a Space press on a button fires click
    expect(control).toHaveAttribute("aria-checked", "true");
  });

  it("does not toggle when disabled", () => {
    const onCheckedChange = vi.fn();
    render(<Switch aria-label="Alerts" disabled onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole("switch");
    expect(control).toBeDisabled();
    fireEvent.click(control);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("merges a className after its own size", () => {
    render(<Switch aria-label="Alerts" className="ml-4 w-12" />);
    const control = screen.getByRole("switch");
    expect(control).toHaveClass("ml-4", "w-12", "h-5");
    expect(control).not.toHaveClass("w-8");
  });

  it("passes aria-describedby through", () => {
    render(<Switch aria-label="Alerts" aria-describedby="hint" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-describedby", "hint");
  });

  describe("locked", () => {
    it("is on, focusable and aria-disabled, with the reason as its description", () => {
      render(<Switch aria-label="Alerts" lockedReason="Required while you're bidding" />);
      const control = screen.getByRole("switch", { name: "Alerts" });
      expect(control).toHaveAttribute("aria-checked", "true");
      expect(control).toHaveAttribute("aria-disabled", "true");
      expect(control).not.toBeDisabled();
      expect(control).toHaveAttribute("data-locked");
      const ids = (control.getAttribute("aria-describedby") ?? "").split(" ");
      const description = ids.map((id) => document.getElementById(id)?.textContent).join(" ");
      expect(description).toContain("On. Required while you're bidding");
    });

    it("keeps a described-by the caller passed, ahead of the reason", () => {
      render(<Switch aria-label="Alerts" lockedReason="Why" aria-describedby="hint" />);
      const ids = (screen.getByRole("switch").getAttribute("aria-describedby") ?? "").split(" ");
      expect(ids[0]).toBe("hint");
      expect(ids).toHaveLength(2);
    });

    it("ignores a press, a checked prop and onCheckedChange", () => {
      const onCheckedChange = vi.fn();
      render(
        <Switch
          aria-label="Alerts"
          lockedReason="Why"
          checked={false}
          onCheckedChange={onCheckedChange}
        />,
      );
      const control = screen.getByRole("switch");
      fireEvent.click(control);
      expect(onCheckedChange).not.toHaveBeenCalled();
      expect(control).toHaveAttribute("aria-checked", "true");
    });

    it("stays locked when disabled is also passed", () => {
      render(<Switch aria-label="Alerts" lockedReason="Why" disabled />);
      expect(screen.getByRole("switch")).not.toBeDisabled();
    });

    it("shows the reason in a tooltip on focus", () => {
      render(<Switch aria-label="Alerts" lockedReason="Required while you're bidding" />);
      act(() => screen.getByRole("switch").focus());
      expect(screen.getByRole("tooltip")).toHaveTextContent("Required while you're bidding");
    });

    it("draws a lock that assistive technology skips, and merges className", () => {
      const { container } = render(
        <Switch aria-label="Alerts" lockedReason="Why" className="ml-2" />,
      );
      expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByRole("switch")).toHaveClass("ml-2", "bg-lax-ink");
    });
  });
});
