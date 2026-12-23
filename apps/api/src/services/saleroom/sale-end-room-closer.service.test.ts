import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { SaleEndRoomCloser } from "./sale-end-room-closer.service.js";

const input = { saleId: "sale-1", actorUserId: "staff-1" };

function setup(closeSession: ReturnType<typeof vi.fn>) {
  const log = { error: vi.fn() };
  return { closer: new SaleEndRoomCloser({ closeSession }, log), log, closeSession };
}

describe("SaleEndRoomCloser", () => {
  it("closes the room of the sale through the room's close command", async () => {
    const { closer, closeSession, log } = setup(
      vi.fn().mockResolvedValue(ok({ sessionId: "session-1" })),
    );
    await closer.closeAfterSaleEnded(input);
    expect(closeSession).toHaveBeenCalledWith(input);
    expect(log.error).not.toHaveBeenCalled();
  });

  it("treats a sale with no room as done", async () => {
    const { closer, log } = setup(
      vi.fn().mockResolvedValue(err({ message: "Saleroom session not found", status: 404 })),
    );
    await expect(closer.closeAfterSaleEnded(input)).resolves.toBeUndefined();
    expect(log.error).not.toHaveBeenCalled();
  });

  it("logs a refused close without failing the caller", async () => {
    const { closer, log } = setup(
      vi.fn().mockResolvedValue(err({ message: "refused", status: 500 })),
    );
    await expect(closer.closeAfterSaleEnded(input)).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ saleId: "sale-1" }),
      "sale_end_room_close_failed",
    );
  });

  it("logs a close that throws without failing the caller", async () => {
    const { closer, log } = setup(vi.fn().mockRejectedValue(new Error("redis down")));
    await expect(closer.closeAfterSaleEnded(input)).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledTimes(1);
  });
});
