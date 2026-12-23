import { describe, expect, it } from "vitest";
import { clearAccountNotice } from "./account-notice-cookie.client";

function readCookie(): string | undefined {
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith("lax_account_notice="))
    ?.slice("lax_account_notice=".length);
}

describe("account notice cookie", () => {
  it("clears the server's notice once shown", () => {
    document.cookie = "lax_account_notice=x; path=/";
    clearAccountNotice();
    expect(readCookie()).toBeUndefined();
  });
});
