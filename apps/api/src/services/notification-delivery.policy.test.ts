import { describe, expect, it } from "vitest";
import { NotificationDeliveryPolicy } from "./notification-delivery.policy.js";

const email = { channelKind: "email" as const, supports: () => true };
const reminder = { type: "watchlist_reminder", legalEntityId: null };

function policy(opts: { enabled?: boolean; muted?: string[] } = {}) {
  return new NotificationDeliveryPolicy(
    { isChannelEnabled: async () => opts.enabled !== false },
    { listMutedAccountIds: async () => opts.muted ?? [] },
  );
}

describe("NotificationDeliveryPolicy.wouldDeliver", () => {
  it("delivers when the switch is on and the channel supports the type", async () => {
    expect(await policy().wouldDeliver("u1", reminder, email)).toBe(true);
  });

  it("does not deliver when the person's switch for the channel is off", async () => {
    expect(await policy({ enabled: false }).wouldDeliver("u1", reminder, email)).toBe(false);
  });

  it("does not deliver a type the channel does not support", async () => {
    const channel = { channelKind: "email" as const, supports: () => false };
    expect(await policy().wouldDeliver("u1", reminder, channel)).toBe(false);
  });

  it("silences a notice about a muted account, but a notice about no account is never muted", async () => {
    const muted = policy({ muted: ["org-1"] });
    expect(
      await muted.wouldDeliver("u1", { type: "lot_ending_soon", legalEntityId: "org-1" }, email),
    ).toBe(false);
    expect(await muted.wouldDeliver("u1", reminder, email)).toBe(true);
  });
});
