import { describe, expect, it } from "vitest";
import { labelForNotification } from "./unsubscribe-copy";

describe("labelForNotification", () => {
  it("names the closing soon email for both ending-soon alert types, as the email footer does", () => {
    expect(labelForNotification("lot_ending_soon")).toBe("closing soon");
    expect(labelForNotification("watchlist_ending_soon")).toBe("closing soon");
  });

  it("keeps the other labels", () => {
    expect(labelForNotification("lot_ended_seller")).toBe("seller lot ended");
    expect(labelForNotification(null)).toBe("this type of");
    expect(labelForNotification("something_else")).toBe("this type of");
  });
});
