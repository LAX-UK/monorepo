import { describe, expect, it } from "vitest";
import { registrationCopyFor } from "./registration-copy";

describe("registrationCopyFor", () => {
  it("words the approved paddle for the room, telephone and absentee bids", () => {
    expect(registrationCopyFor("onsite").paddleLine(47)).toBe(
      "Your paddle: 47. Use it in the room, or for telephone and absentee bids.",
    );
  });

  it("never mentions bidding online on an in-room sale", () => {
    const copy = registrationCopyFor("onsite");
    for (const text of [copy.formTitle, copy.formIntro, copy.paddleLine(47)]) {
      expect(text).not.toMatch(/online|web/i);
    }
  });

  it("keeps the buyer-agent words for sales with web bidding", () => {
    for (const mode of ["online", "hybrid", undefined] as const) {
      const copy = registrationCopyFor(mode);
      expect(copy.formTitle).toBe("Register to bid (buyer agents)");
      expect(copy.paddleLine(5)).toBe("Your paddle for this sale: 5");
    }
  });
});
