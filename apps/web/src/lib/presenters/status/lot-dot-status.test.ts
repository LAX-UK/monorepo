import type { LotStatus } from "@auction/types";
import { STATUS_BADGE_DEFAULT_SHAPE, type StatusBadgeTone } from "@auction/ui/lax/status-badge";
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

  it("global: scheduled → Scheduled neutral", () => {
    expect(lotDotStatusPresentation({ status: "scheduled", context: "global" })).toEqual({
      label: "Scheduled",
      tone: "neutral",
    });
  });

  it("sale-board: scheduled → Not started (neutral)", () => {
    expect(lotDotStatusPresentation({ status: "scheduled", context: "sale-board" })).toEqual({
      label: "Not started",
      tone: "neutral",
    });
  });

  it("global: voided → danger", () => {
    expect(lotDotStatusPresentation({ status: "voided", context: "global" })).toEqual({
      label: "Voided",
      tone: "danger",
    });
  });

  it("covers every lot state in both contexts with its expected label and tone", () => {
    const expected: Record<
      LotStatus,
      Record<"sale-board" | "global", { label: string; tone: StatusBadgeTone }>
    > = {
      draft: {
        "sale-board": { label: "Draft", tone: "neutral" },
        global: { label: "Draft", tone: "neutral" },
      },
      scheduled: {
        "sale-board": { label: "Not started", tone: "neutral" },
        global: { label: "Scheduled", tone: "neutral" },
      },
      active: {
        "sale-board": { label: "Live", tone: "live" },
        global: { label: "Live", tone: "live" },
      },
      ended: {
        "sale-board": { label: "Sold", tone: "success" }, // with a winner
        global: { label: "Ended", tone: "neutral" },
      },
      cancelled: {
        "sale-board": { label: "Withdrawn", tone: "warning" },
        global: { label: "Cancelled", tone: "danger" },
      },
      voided: {
        "sale-board": { label: "Withdrawn", tone: "warning" },
        global: { label: "Voided", tone: "danger" },
      },
    };
    for (const status of Object.keys(expected) as LotStatus[]) {
      for (const context of ["sale-board", "global"] as const) {
        expect(lotDotStatusPresentation({ status, winnerId: "user-1", context })).toEqual(
          expected[status][context],
        );
      }
    }
  });

  it("scheduled on the sale board is a neutral ring, like the sale card Upcoming", () => {
    const { tone } = lotDotStatusPresentation({ status: "scheduled", context: "sale-board" });
    expect(tone).toBe("neutral");
    expect(STATUS_BADGE_DEFAULT_SHAPE[tone]).toBe("ring");
  });

  it("ended lots keep the older bridge's tone for Sold and Unsold", () => {
    for (const winnerId of ["user-1", null]) {
      const legacy = presentationToDotStatus(resolveLotStatusPresentation("ended", { winnerId }));
      const { tone } = lotDotStatusPresentation({
        status: "ended",
        winnerId,
        context: "sale-board",
      });
      expect(tone).toBe(dotToneToBadgeTone(legacy.tone));
    }
  });
});
