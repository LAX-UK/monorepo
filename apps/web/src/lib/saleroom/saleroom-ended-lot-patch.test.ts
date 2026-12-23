import { extractSaleroomEndedLotPatch } from "@/lib/saleroom/saleroom-ended-lot-patch";
import type { SaleroomRealtimePayload } from "@auction/types";
import { describe, expect, it } from "vitest";

function event(
  kind: SaleroomRealtimePayload["kind"],
  extra: Partial<SaleroomRealtimePayload> = {},
): SaleroomRealtimePayload {
  return {
    kind,
    saleId: "sale-1",
    emittedAt: new Date().toISOString(),
    ...extra,
  };
}

describe("extractSaleroomEndedLotPatch", () => {
  it("returns sold patch for a hammer that sold", () => {
    expect(
      extractSaleroomEndedLotPatch(
        event("hammer", {
          lotId: "lot-1",
          lotStatus: "ended",
          lotOutcome: "sold",
        }),
      ),
    ).toEqual({
      status: "ended",
      hasWinner: true,
    });
  });

  it("returns unsold patch for no_sale", () => {
    expect(
      extractSaleroomEndedLotPatch(
        event("no_sale", {
          lotId: "lot-2",
          lotStatus: "ended",
          lotOutcome: "no_sale",
        }),
      ),
    ).toEqual({
      status: "ended",
      hasWinner: false,
    });
  });

  it("returns voided patch without hasWinner", () => {
    expect(
      extractSaleroomEndedLotPatch(event("hammer", { lotId: "lot-3", lotStatus: "voided" })),
    ).toEqual({
      status: "voided",
      hasWinner: false,
    });
  });

  it("returns null for non-terminal events", () => {
    expect(extractSaleroomEndedLotPatch(event("advanced_to_lot", { lotId: "lot-1" }))).toBeNull();
  });
});
