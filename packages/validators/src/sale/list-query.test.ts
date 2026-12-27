import { describe, expect, it } from "vitest";
import { listSalesQuerySchema } from "./list-query.js";

describe("listSalesQuerySchema sort", () => {
  it("accepts newest-ended-first for results", () => {
    expect(listSalesQuerySchema.parse({ sort: "endDesc" }).sort).toBe("endDesc");
    for (const sort of ["createdAsc", "startAsc", "startDesc", "endAsc"]) {
      expect(listSalesQuerySchema.parse({ sort }).sort).toBe(sort);
    }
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

describe("listSalesQuerySchema ids", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";

  it("reads a comma-separated list of sale ids once each", () => {
    expect(listSalesQuerySchema.parse({ ids: `${A}, ${B},${A}` }).ids).toEqual([A, B]);
    expect(listSalesQuerySchema.parse({}).ids).toBeUndefined();
  });

  it("refuses an id that is not one, and more than a hundred", () => {
    expect(listSalesQuerySchema.safeParse({ ids: "nope" }).success).toBe(false);
    const many = Array.from(
      { length: 101 },
      (_, i) => `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`,
    );
    expect(listSalesQuerySchema.safeParse({ ids: many.join(",") }).success).toBe(false);
  });

  it("reads pinned=1 as the pinned filter, and refuses any other value", () => {
    expect(listSalesQuerySchema.parse({ pinned: "1" }).pinned).toBe("1");
    expect(listSalesQuerySchema.parse({}).pinned).toBeUndefined();
    expect(listSalesQuerySchema.safeParse({ pinned: "0" }).success).toBe(false);
  });
});

describe("listSalesQuerySchema departmentIds", () => {
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";

  it("reads a comma list of ids once each", () => {
    expect(listSalesQuerySchema.parse({ departmentIds: `${a},${b},${a}` }).departmentIds).toEqual([
      a,
      b,
    ]);
    expect(listSalesQuerySchema.parse({}).departmentIds).toBeUndefined();
  });

  it("rejects anything that is not an id", () => {
    expect(listSalesQuerySchema.safeParse({ departmentIds: `${a},watches` }).success).toBe(false);
  });
});

describe("listSalesQuerySchema excludeTest", () => {
  it("accepts 1 to leave test sales out, and is off when absent", () => {
    expect(listSalesQuerySchema.parse({ excludeTest: "1" }).excludeTest).toBe("1");
    expect(listSalesQuerySchema.parse({}).excludeTest).toBeUndefined();
  });

  it("rejects anything else", () => {
    expect(listSalesQuerySchema.safeParse({ excludeTest: "0" }).success).toBe(false);
    expect(listSalesQuerySchema.safeParse({ excludeTest: "yes" }).success).toBe(false);
  });
});
