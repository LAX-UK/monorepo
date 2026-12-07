import { describe, expect, it, vi } from "vitest";
import { DomainEventSaleroomSessionOpenAlerts } from "./saleroom-session-open-alerts.js";

const candidate = {
  sessionId: "s1",
  saleId: "sale1",
  saleTitle: "Winter Sale",
  status: "paused" as const,
  lastActivityAt: new Date("2026-12-07T08:00:00Z"),
  saleEndTime: new Date("2026-12-07T09:00:00Z"),
};
const leftOpen = { idleHours: 4, saleEndTime: candidate.saleEndTime };
const alertDay = "2026-12-07";

function setup(alreadyAlerted: boolean) {
  const publish = vi.fn().mockResolvedValue(undefined);
  const reader = {
    lockSession: vi.fn().mockResolvedValue(undefined),
    alertedOn: vi.fn().mockResolvedValue(alreadyAlerted),
  };
  const tx = {};
  const alerts = new DomainEventSaleroomSessionOpenAlerts(
    { runInTransaction: (fn: (t: never) => unknown) => fn(tx as never) } as never,
    reader,
    { withTx: () => ({ publish }) } as never,
  );
  return { alerts, publish, reader, tx };
}

describe("DomainEventSaleroomSessionOpenAlerts", () => {
  it("records one event for the session, under its lock", async () => {
    const { alerts, publish, reader, tx } = setup(false);
    expect(await alerts.raise(candidate, leftOpen, alertDay)).toBe(true);
    expect(reader.lockSession).toHaveBeenCalledWith("s1", tx);
    expect(reader.alertedOn).toHaveBeenCalledWith("s1", alertDay, tx);
    expect(publish).toHaveBeenCalledWith({
      aggregateType: "saleroom_session",
      aggregateId: "s1",
      eventType: "saleroom.session_left_open",
      payload: {
        saleId: "sale1",
        saleTitle: "Winter Sale",
        status: "paused",
        idleHours: 4,
        saleEndTime: "2026-12-07T09:00:00.000Z",
        alertDay: "2026-12-07",
      },
      actorUserId: null,
    });
  });

  it("records nothing when the session was already alerted today", async () => {
    const { alerts, publish } = setup(true);
    expect(await alerts.raise(candidate, leftOpen, alertDay)).toBe(false);
    expect(publish).not.toHaveBeenCalled();
  });
});
