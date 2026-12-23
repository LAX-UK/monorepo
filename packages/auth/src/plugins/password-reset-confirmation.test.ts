import { describe, expect, it, vi } from "vitest";
import { buildEmailAndPasswordBlock } from "./email-password.js";

describe("a password reset that cannot confirm the address", () => {
  it("still ends the sign-ins and finishes the reset", async () => {
    const revokeAllSessions = vi.fn(async () => 2);
    const block = buildEmailAndPasswordBlock({
      sessionsSettingsUrl: "https://account.example.test/account/security",
      revokeAllSessions,
      confirmEmailAfterReset: async () => {
        throw new Error("profile sync down");
      },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(
      block.onPasswordReset({
        user: { id: "u1", email: "a@example.test", name: "A", emailVerified: false },
      }),
    ).resolves.toBeUndefined();

    expect(revokeAllSessions).toHaveBeenCalledWith("u1");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("ends the sign-ins first, so a failing revocation is not hidden by the confirmation", async () => {
    const order: string[] = [];
    const block = buildEmailAndPasswordBlock({
      sessionsSettingsUrl: "https://account.example.test/account/security",
      revokeAllSessions: async () => {
        order.push("revoke");
        return 1;
      },
      confirmEmailAfterReset: async () => {
        order.push("confirm");
      },
    });

    await block.onPasswordReset({
      user: { id: "u1", email: "a@example.test", name: "A", emailVerified: false },
    });

    expect(order).toEqual(["revoke", "confirm"]);
  });
});
