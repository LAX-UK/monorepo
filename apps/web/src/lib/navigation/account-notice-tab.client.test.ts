import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearTabAccountNotice,
  leaveTabAccountNotice,
  readTabAccountNotice,
} from "./account-notice-tab.client";

const CHOSE = { kind: "chose", accountId: "org-1" } as const;
const KEY = "lax.account-notice";

function store(notice: unknown, at = Date.now()) {
  window.sessionStorage.setItem(
    KEY,
    JSON.stringify({ notice: encodeURIComponent(JSON.stringify(notice)), at }),
  );
}

afterEach(() => {
  vi.useRealTimers();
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

  it("lasts as long as the cookie did, and is ignored after that", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
    leaveTabAccountNotice(CHOSE);

    vi.setSystemTime(new Date("2026-11-26T12:00:59Z"));
    expect(readTabAccountNotice()).toEqual(CHOSE);

    vi.setSystemTime(new Date("2026-11-26T12:01:01Z"));
    expect(readTabAccountNotice()).toBeNull();
  });

  it("ignores a notice stamped in the future", () => {
    store(CHOSE, Date.now() + 120_000);
    expect(readTabAccountNotice()).toBeNull();
  });

  it("ignores a stored notice of a kind that is not a tab's own, and bad data", () => {
    store({ kind: "removed", organisationName: "Northbank" });
    expect(readTabAccountNotice()).toBeNull();
    window.sessionStorage.setItem(KEY, "not json");
    expect(readTabAccountNotice()).toBeNull();
    window.sessionStorage.setItem(KEY, JSON.stringify({ notice: "%E0%A4%A", at: Date.now() }));
    expect(readTabAccountNotice()).toBeNull();
    window.sessionStorage.setItem(KEY, encodeURIComponent(JSON.stringify(CHOSE)));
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
