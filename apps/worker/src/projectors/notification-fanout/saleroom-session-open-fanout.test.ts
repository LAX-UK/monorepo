import { describe, expect, it, vi } from "vitest";
import { fanoutSaleroomSessionLeftOpen } from "./saleroom-session-open-fanout.js";

const payload = {
  saleId: "sale-1",
  saleTitle: "Winter Sale",
  status: "live" as const,
  idleHours: 3,
  saleEndTime: "2026-12-02T17:00:00.000Z",
  alertDay: "2026-12-07",
};

function run(staff: Array<{ id: string; email: string; firstName: string | null }>, ops?: string) {
  const enqueue = vi.fn().mockResolvedValue(undefined);
  const listRecipients = vi.fn().mockResolvedValue(staff);
  return {
    enqueue,
    listRecipients,
    done: fanoutSaleroomSessionLeftOpen({
      staffOpsRecipientReader: { listRecipients },
      emailService: { enqueue } as never,
      adminEmailAddress: ops,
      webOrigin: "https://lax.bid/",
      eventId: 9,
      sessionId: "sess-1",
      payload,
    }),
  };
}

describe("fanoutSaleroomSessionLeftOpen", () => {
  it("emails staff who hold auction.manage and always copies the ops inbox", async () => {
    const t = run([{ id: "u1", email: "sam@lax.test", firstName: "Sam" }], "ops@lax.test");
    await t.done;
    expect(t.listRecipients).toHaveBeenCalledWith("auction.manage");
    const sent = t.enqueue.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(sent.map((m) => m.to)).toEqual(["sam@lax.test", "ops@lax.test"]);
    expect(sent[0]).toMatchObject({
      template: "saleroom-session-open-admin-notice",
      userId: "u1",
      idempotencyKey: "saleroom-session-open-admin-notice:9:ops:u1",
    });
    expect(sent[0]?.vars).toMatchObject({
      saleTitle: "Winter Sale",
      idleHours: 3,
      consoleUrl: "https://lax.bid/admin/saleroom/sale-1",
    });
    expect(sent[1]).toMatchObject({
      recipientResolution: "snapshot",
      idempotencyKey: "saleroom-session-open-admin-notice:9:admin",
    });
  });

  it("does not send the ops inbox a second copy when a staff recipient already has it", async () => {
    const t = run([{ id: "u1", email: "Ops@lax.test", firstName: null }], "ops@lax.test");
    await t.done;
    expect(t.enqueue).toHaveBeenCalledTimes(1);
  });

  it("still tells the ops inbox when no staff hold the capability", async () => {
    const t = run([], "ops@lax.test");
    await t.done;
    expect(t.enqueue).toHaveBeenCalledTimes(1);
  });
});
