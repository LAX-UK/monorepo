import { describe, expect, it } from "vitest";
import {
  chooseHostedTheme,
  cookieValue,
  otherTheme,
  resolveHostedTheme,
  themeHintFromSearch,
  themeToggleState,
} from "./theme.js";

describe("resolveHostedTheme", () => {
  it.each([
    ["dark", false, "dark"],
    ["light", true, "light"],
    [null, true, "dark"],
    [null, false, "light"],
    ["sepia", true, "dark"],
  ] as const)("saved %s with a dark system %s is %s", (saved, systemDark, theme) => {
    expect(resolveHostedTheme(saved, systemDark)).toBe(theme);
  });
});

describe("theme toggle", () => {
  const labels = { toDark: "Switch to dark theme", toLight: "Switch to light theme" };

  it("offers the other theme and reports dark as pressed", () => {
    expect(themeToggleState("light", labels)).toEqual({
      label: "Switch to dark theme",
      pressed: "false",
    });
    expect(themeToggleState("dark", labels)).toEqual({
      label: "Switch to light theme",
      pressed: "true",
    });
    expect(otherTheme("dark")).toBe("light");
  });
});

describe("themeHintFromSearch", () => {
  it.each([
    ["?theme=dark", "dark"],
    ["?client_id=lax-bid-web&theme=light&state=x", "light"],
    ["?theme=system", null],
    ["?theme=DARK", null],
    ["?theme=%3Cscript%3E", null],
    ["?theme=", null],
    ["?client_id=lax-bid-web", null],
    ["", null],
  ] as const)("%s gives %s", (search, hint) => {
    expect(themeHintFromSearch(search)).toBe(hint);
  });
});

describe("chooseHostedTheme", () => {
  const base = { hint: null, saved: null, shared: null, systemPrefersDark: false };

  it("follows the product's hint before anything this browser saved", () => {
    expect(
      chooseHostedTheme({ ...base, hint: "light", saved: "dark", systemPrefersDark: true }),
    ).toBe("light");
    expect(chooseHostedTheme({ ...base, hint: "dark", shared: "light" })).toBe("dark");
  });

  it("falls back to this page's saved choice, the shared LAX choice, then the system", () => {
    expect(chooseHostedTheme({ ...base, saved: "dark", shared: "light" })).toBe("dark");
    expect(chooseHostedTheme({ ...base, shared: "dark" })).toBe("dark");
    expect(chooseHostedTheme({ ...base, systemPrefersDark: true })).toBe("dark");
    expect(chooseHostedTheme(base)).toBe("light");
  });

  it("ignores values that are not light or dark at every step", () => {
    expect(
      chooseHostedTheme({ hint: "sepia", saved: "x", shared: "system", systemPrefersDark: true }),
    ).toBe("dark");
  });
});

describe("cookieValue", () => {
  it("reads one cookie by exact name", () => {
    expect(cookieValue("a=1; lax_theme=dark; b=2", "lax_theme")).toBe("dark");
    expect(cookieValue("xlax_theme=dark", "lax_theme")).toBeNull();
    expect(cookieValue("lax_theme=%E0%A4%A", "lax_theme")).toBeNull();
  });
});
