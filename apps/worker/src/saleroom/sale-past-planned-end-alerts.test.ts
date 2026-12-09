import { describe, expect, it, vi } from "vitest";
import { DomainEventSalePastPlannedEndAlerts } from "./sale-past-planned-end-alerts.js";

const candidate = {
  saleId: "sale1",
  saleTitle: "Winter Sale",
  saleEndTime: new Date("2026-12-07T09:00:00Z"),
  openLots: 4,
};
const pastEnd = { openLots: 4, saleEndTime: candidate.saleEndTime };

function setup(alreadyAlerted: boolean) {
  const publish = vi.fn().mockResolvedValue(undefined);
  const reader = {
    lockSale: vi.fn().mockResolvedValue(undefined),
    alerted: vi.fn().mockResolvedValue(alreadyAlerted),
  };
  const tx = {};
  const alerts = new DomainEventSalePastPlannedEndAlerts(
    { runInTransaction: (fn: (t: never) => unknown) => fn(tx as never) } as never,
    reader,
    { withTx: () => ({ publish }) } as never,
  );
  return { alerts, publish, reader, tx };
}

describe("DomainEventSalePastPlannedEndAlerts", () => {
  it("records one event for the sale, under its lock", async () => {
    const { alerts, publish, reader, tx } = setup(false);
    expect(await alerts.raise(candidate, pastEnd)).toBe(true);
    expect(reader.lockSale).toHaveBeenCalledWith("sale1", candidate.saleEndTime, tx);
    expect(reader.alerted).toHaveBeenCalledWith("sale1", candidate.saleEndTime, tx);
    expect(publish).toHaveBeenCalledWith({
      aggregateType: "sale",
      aggregateId: "sale1",
      eventType: "saleroom.sale_past_planned_end",
      payload: {
        saleId: "sale1",
        saleTitle: "Winter Sale",
        openLots: 4,
        saleEndTime: "2026-12-07T09:00:00.000Z",
      },
      actorUserId: null,
    });
  });

  it("records nothing when the sale was already alerted", async () => {
    const { alerts, publish } = setup(true);
    expect(await alerts.raise(candidate, pastEnd)).toBe(false);
    expect(publish).not.toHaveBeenCalled();
  });
});
