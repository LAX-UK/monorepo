import { describe, expect, it } from "vitest";
import { isAccountNotConfirmed } from "./enquiry-errors";

describe("isAccountNotConfirmed", () => {
  it("recognises the shop API's 403 for an account it could not confirm", () => {
    expect(isAccountNotConfirmed(403, { code: "shop.account_not_confirmed" })).toBe(true);
  });

  it.each([
    [403, { error: "csrf_failed" }],
    [403, null],
    [403, "shop.account_not_confirmed"],
    [400, { code: "shop.account_not_confirmed" }],
  ])("ignores status %s with body %j", (status, body) => {
    expect(isAccountNotConfirmed(status, body)).toBe(false);
  });
});
