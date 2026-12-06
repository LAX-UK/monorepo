import { describe, expect, it } from "vitest";
import { SIGN_UP_VIA_FIELD, signUpViaLaxAuctions } from "./sign-up-via.js";

const field = (value: unknown) => ({ [SIGN_UP_VIA_FIELD]: value });

describe("signUpViaLaxAuctions", () => {
  it("reads the marker from the email sign-up body", () => {
    expect(
      signUpViaLaxAuctions({ path: "/sign-up/email", body: field("lax_auctions") }, null),
    ).toBe(true);
  });

  it("reads the marker from the state a social sign-up carried through the provider", () => {
    expect(signUpViaLaxAuctions({ path: "/callback/google" }, field("lax_auctions"))).toBe(true);
  });

  it.each([
    ["another value", { path: "/sign-up/email", body: field("other") }, null],
    ["a value that is not text", { path: "/sign-up/email", body: field(true) }, null],
    ["no marker", { path: "/sign-up/email", body: {} }, null],
    ["no request context", null, null],
    ["a provider callback without it", { path: "/callback/google" }, null],
    ["another value in provider state", { path: "/callback/google" }, field("other")],
    // The body field is honoured only on the email sign-up route.
    ["the field on another route", { path: "/sign-in/email", body: field("lax_auctions") }, null],
    // A body marker does not leak into the social path, nor the state into the email path.
    ["state on the email route", { path: "/sign-up/email", body: {} }, field("lax_auctions")],
  ])("is false for %s", (_name, context, state) => {
    expect(signUpViaLaxAuctions(context, state)).toBe(false);
  });
});
