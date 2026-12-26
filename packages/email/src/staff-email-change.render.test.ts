import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

const NOTICE = {
  userName: "Ada",
  newEmail: "ada.new@example.com",
  whenDisplay: "3 November 2026 at 14:05 GMT",
  deviceLabel: null,
  secureAccountUrl: "https://account.lax.bid/account/security",
} as const;

const CONFIRM = {
  userName: "Ada",
  oldEmail: "ada.old@example.com",
  newEmail: "ada.new@example.com",
  confirmationUrl: "https://account.lax.bid/account/email-change?t=signed.token",
  validForDays: 7,
} as const;

describe("staff-assisted email change emails", () => {
  it("tells the account's address that staff cancelled a pending change, and how to secure it", async () => {
    const { newEmail: _newEmail, ...vars } = NOTICE;
    const rendered = await renderEmail("staff-email-change-cancelled-notice", vars);
    expect(rendered.subject).toBe("Your email address change was cancelled");
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain("A pending change of your email address was cancelled by lax staff");
      expect(body).toContain("https://account.lax.bid/account/security");
      expect(body).toContain("support@lax.bid");
    }
    expect(rendered.html).toContain("lax-account-lockup");
  });

  it("tells the old address who is changing it, to what, and how to stop it", async () => {
    const rendered = await renderEmail("staff-email-change-notice", NOTICE);
    expect(rendered.subject).toBe("Your account email is being changed by lax client services");
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain("ada.new@example.com");
      expect(body).toContain("signed out on every device");
      expect(body).toContain("https://account.lax.bid/account/security");
      expect(body).toContain("support@lax.bid");
    }
    expect(rendered.html).toContain("lax-account-lockup");
    expect(rendered.html).toContain('alt="lax account"');
  });

  it("sends the new address one link, as lax account, and says how long it works", async () => {
    const rendered = await renderEmail("staff-email-change-confirm", CONFIRM);
    expect(rendered.subject).toBe("Confirm your new email address");
    expect(rendered.html).toContain("https://account.lax.bid/account/email-change?t=signed.token");
    expect(rendered.html).toContain("lax-account-lockup");
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain("ada.old@example.com");
      expect(body).toContain("7 days");
      expect(body).toContain("ignore this email");
    }
  });
});

describe("change-email", () => {
  const VARS = {
    userName: "Ada",
    oldEmail: "ada.old@example.com",
    newEmail: "ada.new@example.com",
    confirmationUrl: "https://account.lax.bid/account/email-change?t=signed.token",
    validForDays: 7,
  } as const;

  it("names the shared lax account, says how long the link works and where to get help", async () => {
    const rendered = await renderEmail("change-email", { ...VARS, recipient: "new" });
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain("login email for a lax account");
      expect(body).not.toContain("London Art Exchange account");
      expect(body).toContain("The link works for 7 days.");
      expect(body).toContain("support@lax.bid");
    }
    expect(rendered.html).toContain('href="mailto:support@lax.bid"');
  });

  it("gives the same expiry and support line to the current address", async () => {
    const rendered = await renderEmail("change-email", { ...VARS, recipient: "current" });
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain("The link works for 7 days.");
      expect(body).toContain("support@lax.bid");
    }
  });

  it("leaves the expiry line out of a message queued before it was sent", async () => {
    const { validForDays: _validForDays, ...old } = VARS;
    const rendered = await renderEmail("change-email", { ...old, recipient: "new" });
    expect(rendered.text).not.toContain("The link works for");
  });
});
