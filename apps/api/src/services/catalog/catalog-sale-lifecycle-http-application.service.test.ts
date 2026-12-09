import type { Lot, Sale } from "@auction/types";
import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import { CatalogSaleLifecycleHttpApplicationService } from "./catalog-sale-lifecycle-http-application.service.js";

const sale = { id: "sale-1", title: "Evening sale" } as Sale;
const endInput = {
  userId: "staff-1",
  role: "admin" as const,
  saleId: "sale-1",
  reason: "Room finished",
  staffRoles: undefined,
};

function setup(markOnsiteSaleEnded: ReturnType<typeof vi.fn>) {
  const saleEndRoomCloser = { closeAfterSaleEnded: vi.fn().mockResolvedValue(undefined) };
  const service = new CatalogSaleLifecycleHttpApplicationService(
    {} as never,
    {} as never,
    { markOnsiteSaleEnded } as never,
    saleEndRoomCloser,
    // No media services: the presenter then returns the sale as it is.
    undefined as never,
    undefined as never,
  );
  return { service, saleEndRoomCloser };
}

describe("CatalogSaleLifecycleHttpApplicationService.markOnsiteSaleEnded", () => {
  it("closes the sale's room once the sale has ended", async () => {
    const { service, saleEndRoomCloser } = setup(
      vi.fn().mockResolvedValue(ok({ sale, lots: [] as Lot[] })),
    );
    const outcome = await service.markOnsiteSaleEnded(endInput);
    expect(outcome.kind).toBe("ok");
    expect(saleEndRoomCloser.closeAfterSaleEnded).toHaveBeenCalledWith({
      saleId: "sale-1",
      actorUserId: "staff-1",
    });
  });

  it("leaves the room alone when the sale could not be ended", async () => {
    const { service, saleEndRoomCloser } = setup(
      vi
        .fn()
        .mockResolvedValue(err(new LotError("Only active or scheduled sales can be marked ended"))),
    );
    const outcome = await service.markOnsiteSaleEnded(endInput);
    expect(outcome.kind).toBe("err");
    expect(saleEndRoomCloser.closeAfterSaleEnded).not.toHaveBeenCalled();
  });
});
