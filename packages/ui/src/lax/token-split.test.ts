import { describe, expect, it } from "vitest";
import { splitTokens } from "./token-split.js";

describe("splitTokens", () => {
  it("splits on commas, semicolons and whitespace", () => {
    expect(splitTokens("a@x.com, b@x.com;c@x.com\nd@x.com e@x.com")).toEqual([
      "a@x.com",
      "b@x.com",
      "c@x.com",
      "d@x.com",
      "e@x.com",
    ]);
  });

  it("drops blanks and returns nothing for empty text", () => {
    expect(splitTokens(" , ;; ")).toEqual([]);
    expect(splitTokens("")).toEqual([]);
    expect(splitTokens(",one,,two,")).toEqual(["one", "two"]);
  });
});
