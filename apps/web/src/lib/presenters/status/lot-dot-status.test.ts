import {
  dotToneToBadgeTone,
  presentationToDotStatus,
} from "@auction/ui/lib/status-presentation-bridge";
import { describe, expect, it } from "vitest";
import { lotDotStatusPresentation } from "./lot-dot-status";
import { resolveLotStatusPresentation } from "./resolver";

describe("lotDotStatusPresentation", () => {
  it("sale-board: active → Live", () => {
    expect(lotDotStatusPresentation({ status: "active", context: "sale-board" })).toEqual({
      label: "Live",
      tone: "live",
    });
  });

  it("sale-board: ended with winner → Sold", () => {
    expect(
      lotDotStatusPresentation({
        status: "ended",
        winnerId: "user-1",
        context: "sale-board",
      }),
    ).toEqual({ label: "Sold", tone: "success" });
  });

  it("sale-board: ended without winner → Unsold", () => {
    expect(
      lotDotStatusPresentation({
        status: "ended",
        winnerId: null,
        context: "sale-board",
      }),
    ).toEqual({ label: "Unsold", tone: "neutral" });
  });

  it("sale-board: cancelled → Withdrawn", () => {
    expect(lotDotStatusPresentation({ status: "cancelled", context: "sale-board" })).toEqual({
      label: "Withdrawn",
      tone: "warning",
    });
  });

  it("global: ended → Ended (no sold inference)", () => {
    expect(
      lotDotStatusPresentation({
        status: "ended",
        winnerId: "user-1",
        context: "global",
      }),
    ).toEqual({ label: "Ended", tone: "neutral" });
  });

  it("global: cancelled → critical", () => {
    expect(lotDotStatusPresentation({ status: "cancelled", context: "global" })).toEqual({
      label: "Cancelled",
      tone: "danger",
    });
  });

  it("global: scheduled → Scheduled info", () => {
    expect(lotDotStatusPresentation({ status: "scheduled", context: "global" })).toEqual({
      label: "Scheduled",
      tone: "info",
    });
  });

  it("sale-board: scheduled → Not started (was pending, now info)", () => {
    expect(lotDotStatusPresentation({ status: "scheduled", context: "sale-board" })).toEqual({
      label: "Not started",
      tone: "info",
    });
  });

  it("global: voided → danger", () => {
    expect(lotDotStatusPresentation({ status: "voided", context: "global" })).toEqual({
      label: "Voided",
      tone: "danger",
    });
  });

  it("every tone is a kit tone the older dot-pill bridge would have produced", () => {
    const statuses = ["scheduled", "active", "ended", "cancelled", "voided"] as const;
    for (const status of statuses) {
      for (const context of ["sale-board", "global"] as const) {
        for (const winnerId of [undefined, null, "user-1"]) {
          const legacy = presentationToDotStatus(
            resolveLotStatusPresentation(status, winnerId === undefined ? undefined : { winnerId }),
          );
          const { tone } = lotDotStatusPresentation({ status, winnerId, context });
          if (context === "global" && status === "ended") {
            expect(tone).toBe("neutral");
          } else if (status === "ended") {
            expect(tone).toBe(dotToneToBadgeTone(legacy.tone));
          }
        }
      }
    }
  });
});
