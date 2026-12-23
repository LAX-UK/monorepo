import { describe, expect, it } from "vitest";
import { paddleTakenMessage, saleroomCheckInErrorMessage } from "./check-in-error-messages";

describe("saleroomCheckInErrorMessage", () => {
  it("names the number staff typed when it is already used", () => {
    expect(saleroomCheckInErrorMessage("paddle_taken", "x", { paddleNumber: 152 })).toBe(
      "Paddle 152 is already used in this sale. Choose another number.",
    );
  });

  it("still explains a clash when no number was typed", () => {
    expect(saleroomCheckInErrorMessage("paddle_taken", "x")).toBe(paddleTakenMessage());
    expect(paddleTakenMessage(null)).toBe(
      "That paddle number is already used in this sale. Choose another number.",
    );
  });

  it("names the paddle range for an out-of-range number", () => {
    expect(saleroomCheckInErrorMessage("invalid_paddle", "x")).toBe(
      "Paddle number must be a whole number from 100 to 99999",
    );
  });

  it("says when every number has been used", () => {
    expect(saleroomCheckInErrorMessage("paddle_numbers_exhausted", "x")).toBe(
      "Every paddle number in the range has been used in this sale.",
    );
  });

  it("falls back to the server's message for a code it does not know", () => {
    expect(saleroomCheckInErrorMessage("other", "Server said no")).toBe("Server said no");
    expect(saleroomCheckInErrorMessage(undefined, "Server said no")).toBe("Server said no");
  });
});
