import { describe, expect, it } from "vitest";
import { searchParamsFromHeader } from "./request-search-params";

describe("searchParamsFromHeader", () => {
  it("reads a query string like the page's searchParams", () => {
    expect(searchParamsFromHeader("?utm_source=press&tag=a&tag=b")).toEqual({
      utm_source: "press",
      tag: ["a", "b"],
    });
  });

  it("is empty without a header or a query", () => {
    expect(searchParamsFromHeader(null)).toEqual({});
    expect(searchParamsFromHeader("")).toEqual({});
  });
});
