import { isLotId } from "@/lib/contact/lot-id";
import { describe, expect, it } from "vitest";

describe("isLotId", () => {
  it("accepts a uuid in either case", () => {
    expect(isLotId("40000000-0000-4000-8000-000000000004")).toBe(true);
    expect(isLotId("ABCDEF00-0000-4000-8000-000000000004")).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isLotId("")).toBe(false);
    expect(isLotId("not-a-uuid")).toBe(false);
    expect(isLotId("40000000-0000-4000-8000-000000000004 ")).toBe(false);
  });
});
