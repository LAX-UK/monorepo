import { describe, expect, it } from "vitest";
import { cardRowColumns, cardRowCount } from "./card-row";

describe("cardRowColumns", () => {
  it("makes two cards two columns and three cards three, from 768px", () => {
    expect(cardRowColumns(2)).toBe("md:grid-cols-2");
    expect(cardRowColumns(3)).toBe("md:grid-cols-3");
  });

  it("can hold three cards at two columns until 1024px", () => {
    expect(cardRowColumns(2, "lg")).toBe("md:grid-cols-2");
    expect(cardRowColumns(3, "lg")).toBe("md:grid-cols-2 lg:grid-cols-3");
  });

  it("treats any count but two as a row of three", () => {
    expect(cardRowCount(2)).toBe(2);
    expect(cardRowCount(3)).toBe(3);
  });
});
