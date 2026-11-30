import { describe, expect, it } from "vitest";
import { shouldForgetActingAccount } from "./forget-acting-account";

describe("shouldForgetActingAccount", () => {
  it("forgets the choice when the session ends", () => {
    expect(shouldForgetActingAccount("victoria", null)).toBe(true);
  });

  it("forgets the choice when a different person signs in", () => {
    expect(shouldForgetActingAccount("victoria", "sam")).toBe(true);
  });

  it("keeps the choice while the same person stays signed in, or nobody was signed in", () => {
    expect(shouldForgetActingAccount("victoria", "victoria")).toBe(false);
    expect(shouldForgetActingAccount(null, "victoria")).toBe(false);
    expect(shouldForgetActingAccount(null, null)).toBe(false);
  });
});
