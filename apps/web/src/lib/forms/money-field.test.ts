import { parsePoundsToPence } from "@auction/ui/lib/money";
import { describe, expect, it } from "vitest";
import {
  moneyFieldValue,
  optionalMoneyField,
  penceToPounds,
  requiredMoneyField,
} from "./money-field";

const copy = { invalid: "Not an amount", notPositive: "Above £0", missing: "Enter it" };

describe("moneyFieldValue", () => {
  it("holds whole pence, reading commas and a £ the way people write money", () => {
    expect(moneyFieldValue(parsePoundsToPence("5,000"))).toBe(500_000);
    expect(moneyFieldValue(parsePoundsToPence("£5,000.50"))).toBe(500_050);
  });

  it("holds null for an empty field and NaN for text that is not an amount", () => {
    expect(moneyFieldValue(parsePoundsToPence("  "))).toBeNull();
    expect(moneyFieldValue(parsePoundsToPence("five"))).toBeNaN();
    expect(moneyFieldValue(parsePoundsToPence("5.001"))).toBeNaN();
  });
});

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? null : (result.error?.issues[0]?.message ?? null);
}

describe("optionalMoneyField", () => {
  const schema = optionalMoneyField(copy);

  it("accepts an empty field and a positive amount", () => {
    expect(schema.parse(null)).toBeNull();
    expect(schema.parse(500_000)).toBe(500_000);
  });

  it("says when the text is not an amount, or the amount is £0", () => {
    expect(firstMessage(schema.safeParse(Number.NaN))).toBe("Not an amount");
    expect(firstMessage(schema.safeParse(0))).toBe("Above £0");
  });
});

describe("requiredMoneyField", () => {
  it("asks for the amount when it is empty", () => {
    const schema = requiredMoneyField(copy);
    expect(firstMessage(schema.safeParse(null))).toBe("Enter it");
    expect(schema.parse(1)).toBe(1);
  });
});

describe("penceToPounds", () => {
  it("gives the pounds an API takes", () => {
    expect(penceToPounds(500_050)).toBe(5000.5);
  });
});
