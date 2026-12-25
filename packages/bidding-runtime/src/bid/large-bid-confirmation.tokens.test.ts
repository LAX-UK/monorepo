import { describe, expect, it } from "vitest";
import {
  HmacLargeBidConfirmationTokens,
  LARGE_BID_CONFIRMATION_TTL_MS,
  type LargeBidConfirmationClaims,
} from "./large-bid-confirmation.tokens.js";

const SECRET = "s".repeat(40);
const claims: LargeBidConfirmationClaims = {
  userId: "user-1",
  buyerLegalEntityId: "le-1",
  lotId: "lot-1",
  channel: "web",
  amountMinor: 5_600_000n,
};

function service(now: () => Date, secret = SECRET) {
  let n = 0;
  return new HmacLargeBidConfirmationTokens({ secret, now, newTokenId: () => `tok-${++n}` });
}

describe("HmacLargeBidConfirmationTokens", () => {
  const t0 = new Date("2026-12-21T12:00:00Z");

  it("issues a token that verifies for the same person, account, lot, channel and amount", () => {
    const tokens = service(() => t0);
    const issued = tokens.issue(claims);
    expect(issued.tokenId).toBe("tok-1");
    expect(issued.expiresAt.getTime()).toBe(t0.getTime() + LARGE_BID_CONFIRMATION_TTL_MS);
    expect(LARGE_BID_CONFIRMATION_TTL_MS).toBe(10 * 60 * 1000);
    expect(tokens.verify(issued.token, claims)).toEqual({ ok: true, tokenId: "tok-1" });
  });

  it("gives every token its own id", () => {
    const tokens = service(() => t0);
    expect(tokens.issue(claims).tokenId).not.toBe(tokens.issue(claims).tokenId);
  });

  it("refuses a token whose payload was changed", () => {
    const tokens = service(() => t0);
    const [body, signature] = tokens.issue(claims).token.split(".");
    const payload = JSON.parse(Buffer.from(body ?? "", "base64url").toString("utf8"));
    const forged = Buffer.from(JSON.stringify({ ...payload, a: "100" })).toString("base64url");
    expect(tokens.verify(`${forged}.${signature}`, { ...claims, amountMinor: 100n })).toEqual({
      ok: false,
      reason: "signature",
    });
  });

  it("refuses a token whose signature was changed or that another secret signed", () => {
    const tokens = service(() => t0);
    const { token } = tokens.issue(claims);
    expect(tokens.verify(`${token.slice(0, -2)}xx`, claims)).toEqual({
      ok: false,
      reason: "signature",
    });
    const other = service(() => t0, "o".repeat(40));
    expect(other.verify(token, claims)).toEqual({ ok: false, reason: "signature" });
  });

  it.each(["", "abc", "a.b.c", ".", "a."])("refuses a malformed token %j", (token) => {
    expect(service(() => t0).verify(token, claims)).toMatchObject({ ok: false });
  });

  it("refuses a signed token whose payload is not a confirmation", () => {
    const tokens = service(() => t0) as unknown as { sign(body: string): string };
    const body = Buffer.from(JSON.stringify({ hello: "world" })).toString("base64url");
    const token = `${body}.${tokens.sign(body)}`;
    expect(service(() => t0).verify(token, claims)).toEqual({ ok: false, reason: "malformed" });
  });

  it("accepts a token up to its expiry and refuses it from that moment", () => {
    let now = t0;
    const tokens = service(() => now);
    const { token } = tokens.issue(claims);
    now = new Date(t0.getTime() + LARGE_BID_CONFIRMATION_TTL_MS - 1);
    expect(tokens.verify(token, claims).ok).toBe(true);
    now = new Date(t0.getTime() + LARGE_BID_CONFIRMATION_TTL_MS);
    expect(tokens.verify(token, claims)).toEqual({ ok: false, reason: "expired" });
  });

  it.each([
    ["user", { userId: "user-2" }],
    ["account", { buyerLegalEntityId: "le-2" }],
    ["lot", { lotId: "lot-2" }],
    ["channel", { channel: "auto_bid" as const }],
    ["amount", { amountMinor: 5_600_001n }],
  ])("refuses a token for another %s", (reason, change) => {
    const tokens = service(() => t0);
    const { token } = tokens.issue(claims);
    expect(tokens.verify(token, { ...claims, ...change })).toEqual({ ok: false, reason });
  });

  it("binds a staff channel token to the clerk, not the bidder", () => {
    const tokens = service(() => t0);
    const clerk = { ...claims, channel: "telephone" as const, userId: "clerk-1" };
    const { token } = tokens.issue(clerk);
    expect(tokens.verify(token, clerk).ok).toBe(true);
    expect(tokens.verify(token, { ...clerk, userId: "user-1" })).toEqual({
      ok: false,
      reason: "user",
    });
  });

  it("will not start with a short secret", () => {
    expect(() => service(() => t0, "short")).toThrow(/at least 32/);
  });
});
