import { describe, expect, it } from "vitest";
import { laxDensityAttributes } from "./density-attributes.js";

describe("laxDensityAttributes", () => {
  it("returns the data attribute for each audience", () => {
    expect(laxDensityAttributes("staff")).toEqual({ "data-lax-density": "staff" });
    expect(laxDensityAttributes("client")).toEqual({ "data-lax-density": "client" });
  });
});
