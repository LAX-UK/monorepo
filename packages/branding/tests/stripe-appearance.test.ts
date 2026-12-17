import { describe, expect, it } from "vitest";
import { STRIPE_COLOUR_FALLBACKS, stripeVariables } from "../src/stripe-appearance.js";

describe("stripeVariables", () => {
  it("uses the literals for the scheme when nothing can be read", () => {
    expect(stripeVariables("light").colorBackground).toBe("#ffffff");
    expect(stripeVariables("dark").colorBackground).toBe("#121414");
    expect(stripeVariables("dark").colorDanger).toBe(STRIPE_COLOUR_FALLBACKS.dark.danger);
  });

  it("prefers what the page resolves, passing each token with its fallback", () => {
    const calls: [string, string][] = [];
    const vars = stripeVariables("light", (token, fallback) => {
      calls.push([token, fallback]);
      return "#abcdef";
    });
    expect(vars.colorPrimary).toBe("#abcdef");
    expect(calls).toEqual([
      ["ink", "#181a1a"],
      ["surface", "#ffffff"],
      ["fg", "#181a1a"],
      ["danger", "#b42318"],
    ]);
  });

  it("keeps the radius", () => {
    expect(stripeVariables("light").borderRadius).toBe("8px");
  });
});
