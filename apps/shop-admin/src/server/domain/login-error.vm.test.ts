import { describe, expect, it } from "vitest";
import { shopAdminLoginErrorView } from "./login-error.vm.js";

describe("shopAdminLoginErrorView", () => {
  it("offers retry and switch account for mfa_required", () => {
    const view = shopAdminLoginErrorView("mfa_required");
    expect(view.showRetrySignIn).toBe(true);
    expect(view.showUseDifferentAccount).toBe(true);
  });

  it("offers retry for missing_code", () => {
    const view = shopAdminLoginErrorView("missing_code");
    expect(view.showRetrySignIn).toBe(true);
  });

  it("explains each staff login failure with its own copy and reference", () => {
    for (const reason of [
      "identity_unavailable",
      "token_exchange_failed",
      "invalid_id_token",
      "session_unavailable",
    ]) {
      const view = shopAdminLoginErrorView(reason);
      expect(view.code).toBe(reason);
      expect(view.message).not.toBe(shopAdminLoginErrorView("auth_failed").message);
    }
  });

  it("offers only signing out and in again when a step-up sign-in came back stale", () => {
    const view = shopAdminLoginErrorView("reauth_not_fresh");
    expect(view.code).toBe("reauth_not_fresh");
    expect(view.title).toBe("We could not confirm your sign-in");
    expect(view.showRetrySignIn).toBe(false);
    expect(view.showUseDifferentAccount).toBe(true);
    expect(view.switchAccountLabel).toBe("Sign out and sign in again");
  });

  it("does not echo unknown reason values back to the page", () => {
    expect(shopAdminLoginErrorView("<script>").code).toBe("unknown");
  });
});
