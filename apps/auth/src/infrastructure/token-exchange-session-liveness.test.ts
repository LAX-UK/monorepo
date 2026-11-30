import { describe, expect, it, vi } from "vitest";

import { createTokenExchangePorts } from "./token-exchange-adapters.js";

const isIdentitySessionLiveFor = vi.fn();

describe("token exchange session liveness", () => {
  const now = new Date("2026-11-29T10:00:00Z");
  const ports = createTokenExchangePorts({
    db: {} as never,
    issuer: "https://auth.lax.bid",
    jwks: {} as never,
    signer: {} as never,
    sessions: { isIdentitySessionLiveFor },
    now: () => now,
  });

  it("asks the shared sign-in rule whether the sid is live for that subject, at the current time", async () => {
    isIdentitySessionLiveFor.mockResolvedValueOnce(true);
    await expect(ports.isSessionLive({ sid: "sid-1", subject: "subject-1" })).resolves.toBe(true);
    expect(isIdentitySessionLiveFor).toHaveBeenCalledWith(
      { sid: "sid-1", subjectId: "subject-1" },
      now,
    );
  });

  it("is false when the sign-in has ended or belongs to someone else", async () => {
    isIdentitySessionLiveFor.mockResolvedValueOnce(false);
    await expect(ports.isSessionLive({ sid: "sid-1", subject: "subject-2" })).resolves.toBe(false);
  });
});
