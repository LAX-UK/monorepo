import { describe, expect, it } from "vitest";
import { listSalesQuerySchema } from "./list-query.js";

describe("listSalesQuerySchema sort", () => {
  it("accepts newest-ended-first for results", () => {
    expect(listSalesQuerySchema.parse({ sort: "endDesc" }).sort).toBe("endDesc");
  });

  it("keeps the newest-created default and rejects unknown orders", () => {
    expect(listSalesQuerySchema.parse({}).sort).toBe("createdDesc");
    expect(listSalesQuerySchema.safeParse({ sort: "random" }).success).toBe(false);
  });
});

describe("listSalesQuerySchema staffState", () => {
  it("accepts every bucket of the staff state rule", () => {
    for (const bucket of ["draft", "upcoming", "live", "ended", "cancelled"]) {
      expect(listSalesQuerySchema.parse({ staffState: bucket }).staffState).toBe(bucket);
    }
  });

  it("rejects a stored status that is not a bucket", () => {
    expect(listSalesQuerySchema.safeParse({ staffState: "active" }).success).toBe(false);
    expect(listSalesQuerySchema.parse({}).staffState).toBeUndefined();
  });
});
