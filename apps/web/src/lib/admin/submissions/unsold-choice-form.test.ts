import { describe, expect, it } from "vitest";
import {
  unsoldChoiceDecisionBody,
  unsoldChoiceFormDefaults,
  unsoldChoiceFormSchema,
} from "./unsold-choice-form";

describe("unsold choice form", () => {
  it("starts from the seller's request", () => {
    expect(
      unsoldChoiceFormDefaults({
        requestedChoice: "relist",
        requestedReserve: "4000.00",
      } as never),
    ).toEqual({ choice: "relist", reserve: "4000.00", note: "" });
    expect(unsoldChoiceFormDefaults(null)).toEqual({ choice: "", reserve: "", note: "" });
  });

  it("needs an outcome", () => {
    expect(unsoldChoiceFormSchema.safeParse({ choice: "", reserve: "", note: "" }).success).toBe(
      false,
    );
  });

  it("sends a reserve only for a relist and drops an empty note", () => {
    expect(unsoldChoiceDecisionBody({ choice: "collect", reserve: "4000", note: "" })).toEqual({
      choice: "collect",
      reserve: null,
      note: null,
    });
    expect(unsoldChoiceDecisionBody({ choice: "relist", reserve: "4000", note: "Agreed" })).toEqual(
      { choice: "relist", reserve: "4000", note: "Agreed" },
    );
  });
});

describe("unsold choice form amounts", () => {
  const issues = (values: { choice: string; reserve: string }) =>
    unsoldChoiceFormSchema.safeParse({ ...values, note: "" }).error?.issues ?? [];

  it("refuses a relist reserve that is not an amount, naming the field", () => {
    for (const reserve of ["?"]) {
      const [issue] = issues({ choice: "relist", reserve });
      expect(issue?.message).toBe("Enter an amount in pounds");
      expect(issue?.path).toEqual(["reserve"]);
    }
  });

  it("accepts an empty or readable relist reserve", () => {
    expect(issues({ choice: "relist", reserve: "" })).toEqual([]);
    expect(issues({ choice: "relist", reserve: "1000.50" })).toEqual([]);
  });

  it("ignores the reserve for the other choices, where it is neither shown nor sent", () => {
    expect(issues({ choice: "collect", reserve: "?" })).toEqual([]);
  });
});
