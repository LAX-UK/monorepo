import { describe, expect, it } from "vitest";
import { signInNotice } from "./sign-in-notice.vm";

describe("signInNotice", () => {
  it("says to wait, not that something broke, when sign-in starts were refused", () => {
    expect(signInNotice("rate_limited")).toMatchObject({
      title: "Too many sign-in attempts",
      canRetry: true,
      offerContact: false,
    });
  });

  it("gives an unknown reason the generic retry message", () => {
    expect(signInNotice("anything_else")?.title).toBe("We couldn't sign you in");
  });
});
