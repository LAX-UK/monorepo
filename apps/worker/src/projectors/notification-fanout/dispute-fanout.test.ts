import { FINANCE_ACCESS } from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fanoutDisputeNeedsAllocation } from "./dispute-fanout.js";

const PAYLOAD = {
  amountCents: 20_000,
  currency: "GBP",
  reason: "fraudulent",
  dueBy: "2026-12-30T23:59:59.000Z",
  candidateCount: 2,
};

describe("fanoutDisputeNeedsAllocation", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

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
        dueBy: "Wed 30 Dec, 23:59 GMT",
        reviewUrl: "https://lax.test/admin/disputes/case-1",
      },
    });
    expect(JSON.stringify(call)).not.toMatch(/ch_|du_|last4/);
  });

  it("also copies the ops inbox when finance staff exist", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    await fanoutDisputeNeedsAllocation({
      staffOpsRecipientReader: {
        listRecipients: vi
          .fn()
          .mockResolvedValue([{ id: "u1", email: "f@lax.test", firstName: "Fi" }]),
      },
      emailService: { enqueue } as never,
      supportContactEmail: "help@lax.test",
      adminEmailAddress: "ops@lax.test",
      eventId: 9,
      disputeCaseId: "case-1",
      payload: PAYLOAD,
    });
    expect(enqueue.mock.calls.map((c) => c[0].to)).toEqual(["f@lax.test", "ops@lax.test"]);
    expect(enqueue.mock.calls[1]?.[0]).toMatchObject({
      idempotencyKey: "dispute-opened-notice:9:admin",
    });
  });

  it("sends the ops mailbox the alert when no finance staff are configured", async () => {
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
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]?.[0]).toMatchObject({
      to: "ops@lax.test",
      idempotencyKey: "dispute-opened-notice:9:admin",
    });
  });

  it("sends one email when the ops inbox is also a finance member", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    await fanoutDisputeNeedsAllocation({
      staffOpsRecipientReader: {
        listRecipients: vi
          .fn()
          .mockResolvedValue([{ id: "u1", email: "Ops@LAX.test", firstName: "Fi" }]),
      },
      emailService: { enqueue } as never,
      supportContactEmail: "help@lax.test",
      adminEmailAddress: " ops@lax.test ",
      eventId: 9,
      disputeCaseId: "case-1",
      payload: PAYLOAD,
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]?.[0]).toMatchObject({ to: "Ops@LAX.test", userId: "u1" });
  });

  it("sends only to finance staff when no ops inbox is configured", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    await fanoutDisputeNeedsAllocation({
      staffOpsRecipientReader: {
        listRecipients: vi
          .fn()
          .mockResolvedValue([{ id: "u1", email: "f@lax.test", firstName: null }]),
      },
      emailService: { enqueue } as never,
      supportContactEmail: "help@lax.test",
      eventId: 9,
      disputeCaseId: "case-1",
      payload: PAYLOAD,
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
  });
});
