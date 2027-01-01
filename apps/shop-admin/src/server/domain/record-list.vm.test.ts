import { describe, expect, it } from "vitest";
import { orderRecordHref, parseOrderListQuery } from "./order-list.vm";
import { recordHrefFromList, recordListOrigin } from "./record-list.vm";

const listParam = (href: string) =>
  new URL(href, "http://staff.local").searchParams.get("list") ?? undefined;

describe("recordHrefFromList", () => {
  it("names the list even when nothing is chosen on it", () => {
    expect(recordHrefFromList("/artists", "/artists/a1")).toBe("/artists/a1?list=via%3Dartists");
  });

  it("keeps the record's fragment", () => {
    expect(recordHrefFromList("/disputes", "/orders/o1#payment")).toBe(
      "/orders/o1?list=via%3Ddisputes#payment",
    );
  });
});

describe("recordListOrigin", () => {
  it("gives back the list's filters, sort and page, and the way back to them", () => {
    const href = orderRecordHref(
      parseOrderListQuery({ status: "paid", sort: "total", cursor: "c2" }),
      "o1",
    );
    const origin = recordListOrigin({ list: listParam(href) });
    expect(origin?.via).toBe("orders");
    expect(origin?.search).toEqual({ status: "paid", sort: "total", cursor: "c2" });
    expect(origin?.suffix).toBe("?status=paid&sort=total&cursor=c2");
  });

  it("goes back to a bare list when nothing was chosen", () => {
    expect(recordListOrigin({ list: "via=leads" })?.suffix).toBe("");
  });

  it("is null for a record opened on its own", () => {
    expect(recordListOrigin(undefined)).toBeNull();
    expect(recordListOrigin({})).toBeNull();
    expect(recordListOrigin({ list: "status=paid" })).toBeNull();
  });
});
