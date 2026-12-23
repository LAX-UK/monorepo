import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAX_THEME_INIT_SNIPPET } from "./lax-theme.js";
import { MarketingThemeScript } from "./marketing-theme-script.js";
import { MarketingThemeToggle } from "./marketing-theme-toggle.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

beforeEach(() => {
  localStorage.clear();
  document.cookie = "lax_theme=;path=/;max-age=0";
  document.documentElement.classList.remove("dark");
  vi.stubGlobal("matchMedia", () => ({ matches: false }) as MediaQueryList);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MarketingThemeToggle", () => {
  it("names the theme it switches to and stores the choice", () => {
    render(<MarketingThemeToggle />);
    const button = screen.getByRole("button", { name: "Switch to dark theme" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("lax_theme")).toBe("dark");
    expect(document.cookie).toContain("lax_theme=dark");
    const pressed = screen.getByRole("button", { name: "Switch to light theme" });
    expect(pressed).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pressed);
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("lax_theme")).toBe("light");
  });

  it("starts from the theme already on the page", () => {
    document.documentElement.classList.add("dark");
    render(<MarketingThemeToggle headerTone="on-dark" />);
    expect(screen.getByRole("button", { name: "Switch to light theme" })).toBeInTheDocument();
  });

  it("plays the shared reveal when the browser has View Transitions", () => {
    const startViewTransition = vi.fn((update: () => void) => {
      update();
      return { finished: Promise.resolve() };
    });
    Object.assign(document, { startViewTransition });
    render(<MarketingThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Switch to dark theme" }));
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(document.documentElement).toHaveClass("dark");
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("has no axe violations", async () => {
    const { container } = render(<MarketingThemeToggle />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("MarketingThemeScript", () => {
  it("inlines the shared bootstrap", () => {
    const html = renderToStaticMarkup(<MarketingThemeScript />);
    expect(html).toBe(`<script>${LAX_THEME_INIT_SNIPPET}</script>`);
  });
});
