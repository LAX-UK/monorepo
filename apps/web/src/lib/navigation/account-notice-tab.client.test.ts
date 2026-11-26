import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearTabAccountNotice,
  leaveTabAccountNotice,
  readTabAccountNotice,
} from "./account-notice-tab.client";

const CHOSE = { kind: "chose", accountId: "org-1" } as const;

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  document.cookie = "lax_account_notice=; path=/; max-age=0";
});

describe("a tab's own account notice", () => {
  it("is read back by the same tab until it is cleared", () => {
    leaveTabAccountNotice(CHOSE);
    expect(readTabAccountNotice()).toEqual(CHOSE);
    clearTabAccountNotice();
    expect(readTabAccountNotice()).toBeNull();
  });

  it("never touches the notice cookie every tab shares", () => {
    leaveTabAccountNotice({ kind: "switched_elsewhere", accountId: "me" });
    expect(document.cookie).not.toContain("lax_account_notice");
  });

  it("keeps only the latest notice", () => {
    leaveTabAccountNotice(CHOSE);
    leaveTabAccountNotice({ kind: "switched_elsewhere", accountId: "me" });
    expect(readTabAccountNotice()).toEqual({ kind: "switched_elsewhere", accountId: "me" });
  });

  it("ignores a stored notice of a kind that is not a tab's own", () => {
    window.sessionStorage.setItem(
      "lax.account-notice",
      encodeURIComponent(JSON.stringify({ kind: "removed", organisationName: "Northbank" })),
    );
    expect(readTabAccountNotice()).toBeNull();
    window.sessionStorage.setItem("lax.account-notice", "%E0%A4%A");
    expect(readTabAccountNotice()).toBeNull();
  });

  it("skips the notice quietly when storage is blocked", () => {
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(() => leaveTabAccountNotice(CHOSE)).not.toThrow();
    expect(readTabAccountNotice()).toBeNull();
    expect(() => clearTabAccountNotice()).not.toThrow();
  });
});
