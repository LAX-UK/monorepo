import { describe, expect, it } from "vitest";
import { renderEmail } from "./render.js";

const VARS = {
  userName: "Ada",
  signInUrl: "https://auth.lax.bid/login",
  resetPasswordUrl: "https://auth.lax.bid/forgot-password",
} as const;

describe("account exists email", () => {
  it("tells the holder they already have an account and links to sign in and to reset", async () => {
    const rendered = await renderEmail("account-exists", VARS);

    expect(rendered.subject).toBe("You already have a LAX Account");
    for (const body of [rendered.html, rendered.text]) {
      expect(body).toContain("you already have one");
      expect(body).toContain("https://auth.lax.bid/login");
      expect(body).toContain("https://auth.lax.bid/forgot-password");
    }
    expect(rendered.text).toContain("If this was not you, you can ignore this email.");
  });

  it("is a LAX Account email, with the account footer and no unsubscribe", async () => {
    const rendered = await renderEmail("account-exists", VARS);

    expect(rendered.html).toContain("LAX Account");
    expect(rendered.html.toLowerCase()).not.toContain("unsubscribe");
  });
});
