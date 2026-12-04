import type { NotificationPreference } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "../env.js";
import { createUnsubscribeToken } from "../lib/email-unsubscribe-token.js";
import {
  EmailUnsubscribeService,
  EssentialEmailError,
  InvalidUnsubscribeLinkError,
  unsubscribeTokenIsEssential,
} from "./email-unsubscribe.service.js";

const secret = "test-unsubscribe-secret-long-enough";

function build() {
  const upsert = vi.fn(async () => ({}) as NotificationPreference);
  const suppress = vi.fn(async () => undefined);
  const service = new EmailUnsubscribeService(
    { upsert: suppress } as never,
    { EMAIL_UNSUBSCRIBE_SECRET: secret } as Env,
    { findById: async () => ({ id: "u1", email: "ada@example.com" }) } as never,
    { upsert } as never,
  );
  return { service, upsert, suppress };
}

const typeToken = (notificationType: "outbid" | "lot_won" | "lot_ended_seller") =>
  createUnsubscribeToken({ scope: "type", userId: "u1", notificationType }, secret);

describe("email unsubscribe", () => {
  it.each(["outbid", "lot_won"] as const)(
    "does not switch off the essential %s email",
    async (type) => {
      const { service, upsert, suppress } = build();
      await expect(service.applyToken(typeToken(type))).rejects.toBeInstanceOf(EssentialEmailError);
      expect(upsert).not.toHaveBeenCalled();
      expect(suppress).not.toHaveBeenCalled();
    },
  );

  it("still switches off an optional type", async () => {
    const { service, upsert } = build();
    await service.applyToken(typeToken("lot_ended_seller"));
    expect(upsert).toHaveBeenCalledWith("u1", { lotEndedSellerEmail: false });
  });

  it("is idempotent: a repeated link leaves the same switch off and reports what it covered", async () => {
    const { service, upsert } = build();
    const token = typeToken("lot_ended_seller");
    const first = await service.applyToken(token);
    const second = await service.applyToken(token);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ scope: "type", notificationType: "lot_ended_seller" });
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert.mock.calls[0]).toEqual(upsert.mock.calls[1]);
  });

  it("changes nothing for a token with a bad signature", async () => {
    const { service, upsert, suppress } = build();
    const forged = createUnsubscribeToken(
      { scope: "global", userId: "u1" },
      "another-secret-long-enough-xx",
    );
    await expect(service.applyToken(forged)).rejects.toBeInstanceOf(InvalidUnsubscribeLinkError);
    expect(upsert).not.toHaveBeenCalled();
    expect(suppress).not.toHaveBeenCalled();
  });

  it("still suppresses optional email on a global token", async () => {
    const { service, suppress } = build();
    await service.applyToken(createUnsubscribeToken({ scope: "global", userId: "u1" }, secret));
    expect(suppress).toHaveBeenCalledTimes(1);
  });

  it("tells essential tokens apart", () => {
    expect(
      unsubscribeTokenIsEssential({ scope: "type", userId: "u1", notificationType: "outbid" }),
    ).toBe(true);
    expect(unsubscribeTokenIsEssential({ scope: "global", userId: "u1" })).toBe(false);
    expect(
      unsubscribeTokenIsEssential({
        scope: "type",
        userId: "u1",
        notificationType: "watchlist_reminder",
      }),
    ).toBe(false);
  });
});
