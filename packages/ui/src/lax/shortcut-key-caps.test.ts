import { describe, expect, it } from "vitest";
import { shortcutKeyCaps } from "./shortcut-key-caps.js";

describe("shortcutKeyCaps", () => {
  it("splits a sequence into steps of upper-case letters", () => {
    expect(shortcutKeyCaps("g h")).toEqual([["G"], ["H"]]);
  });

  it("draws mod as ⌘ on a Mac and Ctrl elsewhere, in both syntaxes", () => {
    expect(shortcutKeyCaps("mod+k")).toEqual([["⌘", "K"]]);
    expect(shortcutKeyCaps("$mod+k", { mac: false })).toEqual([["Ctrl", "K"]]);
  });

  it("drops Shift before a symbol, which already implies it", () => {
    expect(shortcutKeyCaps("shift+?")).toEqual([["?"]]);
    expect(shortcutKeyCaps("Shift+a")).toEqual([["Shift", "A"]]);
  });

  it("names special keys in sentence case or as symbols", () => {
    expect(shortcutKeyCaps("escape")).toEqual([["Esc"]]);
    expect(shortcutKeyCaps("ctrl+enter")).toEqual([["Ctrl", "↵"]]);
    expect(shortcutKeyCaps("alt+arrowup")).toEqual([["⌥", "↑"]]);
    expect(shortcutKeyCaps("Tab")).toEqual([["Tab"]]);
  });

  it("treats + as a key on its own or after a modifier", () => {
    expect(shortcutKeyCaps("+")).toEqual([["+"]]);
    expect(shortcutKeyCaps("mod++")).toEqual([["⌘", "+"]]);
  });
});
