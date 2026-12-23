import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAX_ACCOUNT_ORIGIN,
  accountEmailChangePage,
  resolveLaxAccountOrigin,
} from "./lax-account-origin.js";

describe("LAX Account origin", () => {
  it("falls back to the default origin when unset", () => {
    expect(resolveLaxAccountOrigin(undefined)).toBe(DEFAULT_LAX_ACCOUNT_ORIGIN);
  });

  it("always yields an email-change confirmation page, configured or not", () => {
    expect(accountEmailChangePage(undefined)).toBe(
      `${DEFAULT_LAX_ACCOUNT_ORIGIN}/account/email-change`,
    );
    expect(accountEmailChangePage("http://localhost:3040//")).toBe(
      "http://localhost:3040/account/email-change",
    );
  });
});
