import { describe, expect, it } from "vitest";
import { adminAccountingQueueQuerySchema } from "./admin-accounting.js";

describe("adminAccountingQueueQuerySchema", () => {
  it("has the tab, reference and page, and defaults the rest", () => {
    expect(adminAccountingQueueQuerySchema.parse({})).toEqual({
      tab: "needs_person",
      limit: 50,
      offset: 0,
    });
  });

  it("has no company: a request cannot choose it, whatever it sends", () => {
    expect(Object.keys(adminAccountingQueueQuerySchema.shape)).not.toContain("organisation");
    expect(adminAccountingQueueQuerySchema.parse({ organisation: "london_art_exchange" })).toEqual({
      tab: "needs_person",
      limit: 50,
      offset: 0,
    });
  });
});
