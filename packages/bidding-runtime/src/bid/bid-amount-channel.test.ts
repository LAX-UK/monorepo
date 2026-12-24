import { describe, expect, it } from "vitest";
import { bidAmountChannel, isStaffBidChannel } from "./bid-amount-channel.js";

describe("bidAmountChannel", () => {
  it("takes the channel the caller names first", () => {
    expect(bidAmountChannel({ amountChannel: "auto_bid", placement: { placedVia: "web" } })).toBe(
      "auto_bid",
    );
    expect(bidAmountChannel({ amountChannel: "absentee" })).toBe("absentee");
  });

  it.each([
    ["telephone", "telephone"],
    ["saleroom", "saleroom"],
    ["absentee", "absentee"],
    ["web", "web"],
    [undefined, "web"],
    ["something_else", "web"],
  ])("reads placedVia %j as %s", (placedVia, channel) => {
    expect(bidAmountChannel({ placement: placedVia ? { placedVia } : undefined })).toBe(channel);
  });

  it("calls only telephone and saleroom staff channels", () => {
    expect(
      (["web", "auto_bid", "absentee", "telephone", "saleroom"] as const).filter(isStaffBidChannel),
    ).toEqual(["telephone", "saleroom"]);
  });
});
