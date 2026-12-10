import { describe, expect, it } from "vitest";
import { SIGN_UP_VIA_FIELD } from "../../auth-hooks/sign-up-via.js";
import { signUpViaFields } from "./sign-up-via.js";

describe("sign-up marker sent from the hosted pages", () => {
  it("names lax auctions under the field the issuer reads", () => {
    expect(signUpViaFields("lax_auctions")).toEqual({ [SIGN_UP_VIA_FIELD]: "lax_auctions" });
  });

  it("adds nothing for a missing, empty or any other value", () => {
    expect(signUpViaFields(undefined)).toEqual({});
    expect(signUpViaFields("")).toEqual({});
    expect(signUpViaFields("shop")).toEqual({});
  });
});
