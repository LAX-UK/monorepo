import { describe, expect, it } from "vitest";
import { closeConfirmBody, withOpenLots } from "./close-confirm";

const lot = (remoteStatus: string, atgLotId: string | null = "a") =>
  ({ remoteStatus, sold: remoteStatus === "4", atgLotId }) as never;

describe("closeConfirmBody", () => {
  it("leaves the text alone when every lot has ended", () => {
    expect(closeConfirmBody("Body.", { lots: [lot("4"), lot("2")] })).toBe("Body.");
  });

  it("states how many lots are still open", () => {
    expect(closeConfirmBody("Body.", { lots: [lot("4"), lot("1"), lot("9")] })).toBe(
      "2 lots are still open on ATG. Body.",
    );
    expect(closeConfirmBody("Body.", { lots: [lot("4"), lot("0")] })).toBe(
      "1 lot is still open on ATG. Body.",
    );
  });

  it("does not count lots never sent to ATG", () => {
    expect(closeConfirmBody("Body.", { lots: [lot("2"), lot("0", null)] })).toBe("Body.");
  });
});

describe("withOpenLots", () => {
  it("states a count of open lots the same way, and says nothing for none", () => {
    expect(withOpenLots("Body.", 3)).toBe("3 lots are still open on ATG. Body.");
    expect(withOpenLots("Body.", 1)).toBe("1 lot is still open on ATG. Body.");
    expect(withOpenLots("Body.", 0)).toBe("Body.");
  });
});
