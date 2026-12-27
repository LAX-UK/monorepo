import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Kbd, ShortcutKeys } from "./kbd.js";

describe("Kbd", () => {
  it("is a kbd element holding its text", () => {
    render(<Kbd>⌘K</Kbd>);
    expect(screen.getByText("⌘K").tagName).toBe("KBD");
  });

  it("merges a className after its own", () => {
    render(<Kbd className="ml-auto h-6">K</Kbd>);
    expect(screen.getByText("K")).toHaveClass("ml-auto", "h-6", "rounded-lax-badge");
    expect(screen.getByText("K")).not.toHaveClass("h-5");
  });
});

describe("ShortcutKeys", () => {
  const caps = (container: HTMLElement) =>
    [...container.querySelectorAll("kbd")].map((node) => node.textContent);

  it("draws a single key as one key cap", () => {
    const { container } = render(<ShortcutKeys keys="?" />);
    expect(caps(container)).toEqual(["?"]);
  });

  it("draws a chord as one cap per key, with ⌘ for mod on a Mac", async () => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
    const { container } = render(<ShortcutKeys keys="mod+s" />);
    await waitFor(() => expect(caps(container)).toEqual(["⌘", "S"]));
  });

  it("switches mod to Ctrl after mount off a Mac", async () => {
    Object.defineProperty(navigator, "platform", { value: "Win32", configurable: true });
    const { container } = render(<ShortcutKeys keys="mod+s" />);
    await waitFor(() => expect(caps(container)).toEqual(["Ctrl", "S"]));
  });

  it("joins the steps of a sequence with 'then', or sets them side by side", () => {
    const { container, rerender } = render(<ShortcutKeys keys="g o" />);
    expect(caps(container)).toEqual(["G", "O"]);
    expect(screen.getByText("then")).toBeInTheDocument();
    rerender(<ShortcutKeys keys="g o" sequence="caps" />);
    expect(screen.queryByText("then")).toBeNull();
    expect(caps(container)).toEqual(["G", "O"]);
  });

  it("merges a className onto the wrapper", () => {
    const { container } = render(<ShortcutKeys keys="g" className="pl-4" />);
    expect(container.firstElementChild).toHaveClass("pl-4", "inline-flex");
  });
});
