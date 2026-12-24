import { describe, expect, it } from "vitest";
import { usablePlatformDefault } from "./drizzle-bid-ceiling.reader.js";

describe("usablePlatformDefault", () => {
  it("keeps a positive amount as stored", () => {
    expect(usablePlatformDefault("100000000.00")).toBe("100000000.00");
    expect(usablePlatformDefault(" 250000 ")).toBe("250000");
    expect(usablePlatformDefault("0.01")).toBe("0.01");
  });

  it.each([null, undefined, "", "0", "0.00", "-5.00", "abc", "1e9", "10.001", "1,000.00", "NaN"])(
    "falls back to the built-in default for %j",
    (stored) => {
      expect(usablePlatformDefault(stored)).toBeNull();
    },
  );
});
