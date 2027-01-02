import { describe, expect, it } from "vitest";
import { auditActionOptions } from "./audit-action-options";

describe("audit action options", () => {
  it("offers no London Art Exchange events", () => {
    const values = auditActionOptions().map((option) => option.value);
    expect(values).toContain("payment.captured");
    expect(values.filter((value) => /^(shop|alert)\./.test(value))).toEqual([]);
  });
});
