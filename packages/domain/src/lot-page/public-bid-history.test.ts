import { describe, expect, it } from "vitest";
import {
  maskedPaddleAccessibleName,
  maskedPaddleLabel,
  paddleEnding,
  toPublicBidHistory,
} from "./public-bid-history.js";

describe("paddleEnding", () => {
  it.each([
    [147, "47"],
    [1047, "47"],
    [47, "47"],
    [100, "00"],
    [7, "07"],
    [0, "00"],
  ])("keeps only the last two digits of paddle %i", (paddle, ending) => {
    expect(paddleEnding(paddle)).toBe(ending);
  });

  it.each([null, undefined, -3, 4.5, Number.NaN])("has no ending for %s", (paddle) => {
    expect(paddleEnding(paddle)).toBeNull();
  });
});

describe("masked paddle wording", () => {
  it("reads as bullets on screen and as the ending to a screen reader", () => {
    expect(maskedPaddleLabel("47")).toBe("Paddle ••47");
    expect(maskedPaddleAccessibleName("47")).toBe("Paddle ending 47");
  });
});

describe("toPublicBidHistory", () => {
  it("carries the paddle ending and nothing that could rebuild the paddle", () => {
    const history = toPublicBidHistory(
      [
        {
          amount: "10.00",
          createdAt: "2026-11-03T20:00:00.000Z",
          placedByViewer: false,
          paddleEnding: "47",
        },
        { amount: "9.00", createdAt: "2026-11-03T19:00:00.000Z", placedByViewer: false },
      ],
      2,
    );
    expect(history.entries.map((entry) => entry.paddleEnding)).toEqual(["47", null]);
  });
});
