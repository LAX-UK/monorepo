import { describe, expect, it } from "vitest";
import { parseOrderListQuery } from "./admin-order-list-query.js";

describe("parseOrderListQuery, gallery reconciliation", () => {
  it("passes the channel on", () => {
    expect(parseOrderListQuery({ channel: "gallery" })).toEqual({ channel: "gallery" });
    expect(parseOrderListQuery({ channel: "shop" })).toEqual({ channel: "shop" });
  });

  it("reads a payment method as a gallery sale's, whatever channel was asked for", () => {
    expect(parseOrderListQuery({ payment: "cash" })).toEqual({
      channel: "gallery",
      payment: "cash",
    });
    expect(parseOrderListQuery({ channel: "shop", payment: "card_terminal" })).toEqual({
      channel: "gallery",
      payment: "card_terminal",
    });
  });
});
