import { describe, expect, it } from "vitest";
import { BankSourceSealer, BankSourceSealingError } from "./bank-source-sealer.js";

const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

describe("BankSourceSealer", () => {
  it("seals into a v1 envelope that never shows the digits, and opens it again", () => {
    const sealer = BankSourceSealer.fromKey(KEY);
    const sealed = sealer.seal("87654321");
    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain("87654321");
    expect(sealer.open(sealed)).toBe("87654321");
    // A fresh nonce each time: the same number never seals to the same value.
    expect(sealer.seal("87654321")).not.toBe(sealed);
  });

  it("refuses a missing or malformed key without echoing it", () => {
    for (const key of [undefined, null, "", "   "]) {
      expect(() => BankSourceSealer.fromKey(key)).toThrowError(
        expect.objectContaining({ code: "key_missing" }),
      );
    }
    const error = (() => {
      try {
        BankSourceSealer.fromKey("not-a-key-at-all");
      } catch (e) {
        return e as Error;
      }
      return null;
    })();
    expect(error).toBeInstanceOf(BankSourceSealingError);
    expect(error?.message).not.toContain("not-a-key-at-all");
  });

  it("refuses a value that is not an envelope, one sealed with another key, or one altered", () => {
    const sealer = BankSourceSealer.fromKey(KEY);
    expect(() => sealer.open("87654321")).toThrowError(
      expect.objectContaining({ code: "unreadable" }),
    );
    const other = BankSourceSealer.fromKey("ff".repeat(32));
    expect(() => sealer.open(other.seal("87654321"))).toThrowError(
      expect.objectContaining({ code: "unreadable" }),
    );
    const sealed = sealer.seal("87654321");
    const altered = `${sealed.slice(0, -2)}${sealed.endsWith("AA") ? "BB" : "AA"}`;
    expect(() => sealer.open(altered)).toThrowError(
      expect.objectContaining({ code: "unreadable" }),
    );
  });
});
