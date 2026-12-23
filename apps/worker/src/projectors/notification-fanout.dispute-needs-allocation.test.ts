import type { IEmailService } from "@auction/email";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectorRunContext } from "./lib/projector.types.js";
import { NOTIFICATION_FANOUT_PROJECTOR, processNotificationFanout } from "./notification-fanout.js";

const log = pino({ level: "silent" });
const CASE_ID = "5c1e7d3a-92b4-4f68-a0d1-3e8b6f2c4a97";

function run(candidateCount: number) {
  const enqueue = vi.fn();
  const advanceCursor = vi.fn();
  const ctx = {
    projectorStateRepo: { getCursor: vi.fn().mockResolvedValue(40), advanceCursor },
    domainEventReader: {
      listAfterCursor: vi.fn().mockResolvedValue([
        {
          id: 41,
          eventType: "dispute_case.needs_allocation",
          aggregateId: CASE_ID,
          payload: {
            amountCents: 125_000,
            currency: "GBP",
            reason: "fraudulent",
            dueBy: "2026-12-10T12:00:00.000Z",
            candidateCount,
          },
          producer: "apps/api",
        },
      ]),
    },
    projectorFailureRecorder: { record: vi.fn() },
    notificationFanoutReader: {},
    staffOpsRecipientReader: {
      listRecipients: vi
        .fn()
        .mockResolvedValue([{ id: "u1", email: "fin@example.test", firstName: "Fin" }]),
    },
    adminEmailAddress: "admin@example.test",
    webOrigin: "https://example.test",
  } as unknown as ProjectorRunContext;
  const done = processNotificationFanout({
    ctx,
    log,
    emailService: { enqueue } as unknown as IEmailService,
    supportContactEmail: "support@example.test",
    adminPayoutsUrl: "https://example.test/admin/payouts",
  });
  return { done, enqueue, advanceCursor };
}

describe("notification fanout of an unallocated dispute", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("queues the finance alert for a dispute_case.needs_allocation event, then moves past it", async () => {
    const { done, enqueue, advanceCursor } = run(3);
    await done;

    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "admin@example.test",
        idempotencyKey: "dispute-opened-notice:41:admin",
      }),
    );
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        template: "dispute-opened-notice",
        to: "fin@example.test",
        idempotencyKey: "dispute-opened-notice:41:ops:u1",
        vars: expect.objectContaining({
          needsAllocation: true,
          entityName: "a combined payment",
          dueBy: "Thu 10 Dec, 12:00 GMT",
          reviewUrl: expect.stringContaining(CASE_ID),
        }),
      }),
    );
    expect(advanceCursor).toHaveBeenCalledWith(NOTIFICATION_FANOUT_PROJECTOR, 41);
  });

  it("words a charge with no candidate invoice as matching no single invoice", async () => {
    const { done, enqueue } = run(0);
    await done;

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        vars: expect.objectContaining({ entityName: "a payment that matches no single invoice" }),
      }),
    );
  });
});
