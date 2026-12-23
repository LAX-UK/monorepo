import { describe, expect, it } from "vitest";
import { listLotsQuerySchema } from "./list-query.js";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("listLotsQuerySchema ids", () => {
  it("reads a comma list of lot ids", () => {
    expect(listLotsQuerySchema.parse({ ids: `${A}, ${B}` }).ids).toEqual([A, B]);
  });

  it("leaves ids unset when absent or blank", () => {
    expect(listLotsQuerySchema.parse({}).ids).toBeUndefined();
    expect(listLotsQuerySchema.parse({ ids: " " }).ids).toBeUndefined();
  });

  it("refuses an id that is not a UUID, and more than 100 ids", () => {
    expect(listLotsQuerySchema.safeParse({ ids: `${A},nope` }).success).toBe(false);
    const many = Array.from({ length: 101 }, () => A).join(",");
    expect(listLotsQuerySchema.safeParse({ ids: many }).success).toBe(false);
  });
});
