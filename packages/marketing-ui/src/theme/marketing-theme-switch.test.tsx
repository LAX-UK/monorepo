import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stepLaxThemeChoice } from "./lax-theme-choice.js";
import { MarketingThemeSwitch } from "./marketing-theme-switch.js";

function stubSystem(prefersDark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({ matches: prefersDark && query === "(prefers-color-scheme: dark)" }) as MediaQueryList,
  );
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = "lax_theme=;path=/;max-age=0";
  document.documentElement.classList.remove("dark");
  stubSystem(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const radio = (name: string) => screen.getByRole("radio", { name });

describe("MarketingThemeSwitch", () => {
  it("is a named group of three radios, system marked when nothing is stored", () => {
    render(<MarketingThemeSwitch />);
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual([
      "Light",
      "Dark",
      "Match device",
    ]);
    expect(radio("Match device")).toHaveAttribute("aria-checked", "true");
    expect(radio("Light")).toHaveAttribute("aria-checked", "false");
  });

  it("marks the stored choice on load", () => {
    localStorage.setItem("lax_theme", "dark");
    render(<MarketingThemeSwitch />);
    expect(radio("Dark")).toHaveAttribute("aria-checked", "true");
  });

  it("stores dark and light and sets the page class", () => {
    render(<MarketingThemeSwitch />);
    fireEvent.click(radio("Dark"));
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("lax_theme")).toBe("dark");
    expect(radio("Dark")).toHaveAttribute("aria-checked", "true");
    fireEvent.click(radio("Light"));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.cookie).toContain("lax_theme=light");
  });

  it("system forgets the choice and follows the device", () => {
    stubSystem(true);
    localStorage.setItem("lax_theme", "light");
    render(<MarketingThemeSwitch />);
    fireEvent.click(radio("Match device"));
    expect(localStorage.getItem("lax_theme")).toBeNull();
    expect(document.cookie).not.toContain("lax_theme=light");
    expect(document.documentElement).toHaveClass("dark");
    expect(radio("Match device")).toHaveAttribute("aria-checked", "true");
  });

  it("follows the device live while Match device is chosen, and stops when it is not", () => {
    let listener: (() => void) | null = null;
    const query = {
      matches: false,
      addEventListener: (_: string, fn: () => void) => {
        listener = fn;
      },
      removeEventListener: () => {
        listener = null;
      },
    };
    vi.stubGlobal("matchMedia", () => query);
    render(<MarketingThemeSwitch />);
    expect(listener).not.toBeNull();
    query.matches = true;
    act(() => (listener as unknown as () => void)());
    expect(document.documentElement).toHaveClass("dark");
    fireEvent.click(radio("Light"));
    expect(listener).toBeNull();
  });

  it("gives each option a 44px hit area", () => {
    render(<MarketingThemeSwitch />);
    for (const r of screen.getAllByRole("radio")) expect(r).toHaveClass("min-h-11");
  });

  it("has one tab stop, the checked radio, and arrows move the choice", () => {
    render(<MarketingThemeSwitch />);
    expect(radio("Match device")).toHaveAttribute("tabindex", "0");
    expect(radio("Light")).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(radio("Match device"), { key: "ArrowRight" });
    expect(radio("Light")).toHaveAttribute("aria-checked", "true");
    expect(radio("Light")).toHaveFocus();
    fireEvent.keyDown(radio("Light"), { key: "ArrowLeft" });
    expect(radio("Match device")).toHaveAttribute("aria-checked", "true");
  });

  it("jumps to the first choice on Home and the last on End", () => {
    render(<MarketingThemeSwitch />);
    fireEvent.keyDown(radio("Match device"), { key: "Home" });
    expect(radio("Light")).toHaveAttribute("aria-checked", "true");
    expect(radio("Light")).toHaveFocus();
    fireEvent.keyDown(radio("Light"), { key: "End" });
    expect(radio("Match device")).toHaveAttribute("aria-checked", "true");
    expect(radio("Match device")).toHaveFocus();
  });

  it("accepts a custom group name", () => {
    render(<MarketingThemeSwitch label="Colour theme" />);
    expect(screen.getByRole("radiogroup", { name: "Colour theme" })).toBeInTheDocument();
  });
});

describe("stepLaxThemeChoice", () => {
  it("wraps in both directions", () => {
    expect(stepLaxThemeChoice("system", 1)).toBe("light");
    expect(stepLaxThemeChoice("light", -1)).toBe("system");
    expect(stepLaxThemeChoice("light", 1)).toBe("dark");
  });
});
