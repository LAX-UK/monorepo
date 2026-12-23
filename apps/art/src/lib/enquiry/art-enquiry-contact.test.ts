import type { ArtViewerState } from "@/lib/art-viewer-state";
import { describe, expect, it } from "vitest";
import { toArtEnquiryContact } from "./art-enquiry-contact";

const SIGNED_IN: ArtViewerState = {
  kind: "authenticated",
  displayName: "Ada Lovelace",
  email: "ada@example.com",
  verifiedPhone: "+447700900123",
  accountHref: "/account",
  logoutHref: "/logout",
};

describe("toArtEnquiryContact", () => {
  it("gives a signed-in visitor their account details and sign-out address", () => {
    expect(toArtEnquiryContact(SIGNED_IN)).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
      phone: "+447700900123",
      signOutHref: "/logout",
    });
  });

  it("leaves the name blank when the account has none and the display name is its email", () => {
    expect(toArtEnquiryContact({ ...SIGNED_IN, displayName: "ada@example.com" })).toMatchObject({
      name: "",
      email: "ada@example.com",
    });
  });

  it("gives guests, and states that are not signed in, an empty contact with no sign-out", () => {
    const empty = { name: "", email: "", phone: "" };
    expect(
      toArtEnquiryContact({ kind: "guest", loginHref: "/login", registerHref: "/register" }),
    ).toEqual(empty);
    expect(toArtEnquiryContact({ kind: "unavailable", message: "Down" })).toEqual(empty);
  });
});
