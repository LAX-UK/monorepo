import { describe, expect, it, vi } from "vitest";
import type { IStripeConnectService } from "../interfaces/stripe-connect.js";
import { AdminStripeConnectApplicationService } from "./admin-stripe-connect-application.service.js";

const entityId = "11111111-1111-4111-8111-111111111111";
const secretUrl = "https://connect.example.test/setup/secret-token";

function make(order: string[] = []) {
  const publish = vi.fn().mockImplementation(async () => {
    order.push("audit");
  });
  const stripe = {
    createOnboardingLink: vi.fn().mockImplementation(async () => {
      order.push("stripe");
      return { url: secretUrl };
    }),
    syncAccountFromStripe: vi.fn().mockImplementation(async () => {
      order.push("stripe");
      return { status: "ok" };
    }),
  } as unknown as IStripeConnectService;
  const service = new AdminStripeConnectApplicationService(stripe, undefined, { publish } as never);
  return { service, publish, stripe };
}

describe("AdminStripeConnectApplicationService audit", () => {
  it("records who made an onboarding link, before Stripe, without the URL", async () => {
    const order: string[] = [];
    const { service, publish } = make(order);
    await service.createOnboardingLink("staff-1", entityId, "https://w/a", "https://w/b");
    expect(order).toEqual(["audit", "stripe"]);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateType: "legal_entity",
        aggregateId: entityId,
        eventType: "legal_entity.stripe_connect_onboarding_link_created",
        actorUserId: "staff-1",
      }),
    );
    expect(JSON.stringify(publish.mock.calls)).not.toContain("secret-token");
    expect(JSON.stringify(publish.mock.calls)).not.toContain("https://w/");
  });

  it("records who synced an account", async () => {
    const { service, publish } = make();
    await service.syncAccountFromStripe("staff-1", entityId);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateId: entityId,
        eventType: "legal_entity.stripe_connect_sync_requested",
        actorUserId: "staff-1",
      }),
    );
  });

  it("does not call Stripe when the audit entry cannot be written", async () => {
    const { service, publish, stripe } = make();
    publish.mockRejectedValueOnce(new Error("db down"));
    await expect(
      service.createOnboardingLink("staff-1", entityId, "https://w/a", "https://w/b"),
    ).rejects.toThrow();
    expect(stripe.createOnboardingLink).not.toHaveBeenCalled();
  });
});
