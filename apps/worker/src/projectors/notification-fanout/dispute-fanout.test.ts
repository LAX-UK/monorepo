import { FINANCE_ACCESS } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { fanoutDisputeNeedsAllocation } from "./dispute-fanout.js";

const PAYLOAD = {
  amountCents: 20_000,
  currency: "GBP",
  reason: "fraudulent",
  dueBy: "2026-12-30T23:59:59.000Z",
  candidateCount: 2,
};

describe("fanoutDisputeNeedsAllocation", () => {
  it("emails finance staff with the due date and a link, once per recipient and event", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    const listRecipients = vi
      .fn()
      .mockResolvedValue([{ id: "u1", email: "f@lax.test", firstName: "Fi" }]);

    await fanoutDisputeNeedsAllocation({
      staffOpsRecipientReader: { listRecipients },
      emailService: { enqueue } as never,
      supportContactEmail: "help@lax.test",
      webOrigin: "https://lax.test/",
      eventId: 9,
      disputeCaseId: "case-1",
      payload: PAYLOAD,
    });

    expect(listRecipients).toHaveBeenCalledWith(FINANCE_ACCESS);
    expect(enqueue).toHaveBeenCalledTimes(1);
    const call = enqueue.mock.calls[0]?.[0];
    expect(call).toMatchObject({
      template: "dispute-opened-notice",
      to: "f@lax.test",
      idempotencyKey: "dispute-opened-notice:9:ops:u1",
      vars: {
        needsAllocation: true,
        amount: "200.00",
        currency: "GBP",
        dueBy: "2026-12-30",
        reviewUrl: "https://lax.test/admin/disputes/case-1",
      },
    });
    expect(JSON.stringify(call)).not.toMatch(/ch_|du_|last4/);
  });

  it("falls back to the ops mailbox when no staff are configured", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    await fanoutDisputeNeedsAllocation({
      staffOpsRecipientReader: { listRecipients: vi.fn().mockResolvedValue([]) },
      emailService: { enqueue } as never,
      supportContactEmail: "help@lax.test",
      adminEmailAddress: "ops@lax.test",
      eventId: 9,
      disputeCaseId: "case-1",
      payload: PAYLOAD,
    });
    expect(enqueue.mock.calls[0]?.[0]).toMatchObject({
      to: "ops@lax.test",
      idempotencyKey: "dispute-opened-notice:9:admin",
    });
  });
});
