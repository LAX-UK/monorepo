import { describe, expect, it } from "vitest";
import { AUTH_ERROR_MESSAGES } from "./auth-error-code";

describe("AUTH_ERROR_MESSAGES words (CSW-109)", () => {
  it("names the second step 'two-step verification', as Account, hosted sign-in and email do", () => {
    for (const message of Object.values(AUTH_ERROR_MESSAGES)) {
      expect(message).not.toMatch(/two-factor|two factor|\b2fa\b/i);
    }
    expect(AUTH_ERROR_MESSAGES.two_factor_disable_failed).toBe(
      "We could not turn off two-step verification. Check your password and try again.",
    );
    expect(AUTH_ERROR_MESSAGES.two_factor_required_by_policy).toContain(
      "requires two-step verification",
    );
  });

  it("does not call the sign-in a 'session'", () => {
    expect(AUTH_ERROR_MESSAGES.two_factor_session_expired).toBe(
      "Your sign-in timed out. Please sign in again and enter your code.",
    );
  });
});
