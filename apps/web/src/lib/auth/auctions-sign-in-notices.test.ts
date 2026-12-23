import { describe, expect, it } from "vitest";
import {
  AUCTIONS_NOTICES,
  type AuctionsNoticeKind,
  resolveNoticeAction,
} from "./auctions-sign-in-notices";

const targets = { contact: "/contact", use_another_account: "/switch", try_again: "/again" };

describe("auctions sign-in notices", () => {
  it.each<[AuctionsNoticeKind, string, string | undefined]>([
    ["staff", "Use another account", "/switch"],
    ["account_deleting", "Contact us", "/contact"],
    ["account_unusable", "Contact us", "/contact"],
    ["email_unusable", "Contact us", "/contact"],
    ["service_unavailable", "Try again", "/again"],
    ["sign_out_failed", "Try again", "/again"],
    ["invalid_link", "", undefined],
  ])("%s resolves its action", (kind, label, href) => {
    const action = resolveNoticeAction(kind, targets);
    expect(action?.href).toBe(href);
    expect(action?.label ?? "").toBe(label);
  });

  it("has no action when the page gave no target for it", () => {
    expect(resolveNoticeAction("service_unavailable", {})).toBeUndefined();
  });

  it("uses the table's wording for the 50-character limit", () => {
    expect(AUCTIONS_NOTICES.email_unusable.description).toContain("up to 50 characters");
  });
});
