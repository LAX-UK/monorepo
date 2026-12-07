import { describe, expect, it } from "vitest";
import { type SendTransferFact, settleSendOutcome } from "./payout-send-outcome.js";

const t = (
  lineId: string | null,
  status: SendTransferFact["status"],
  amountMinor: number,
  attempt = 1,
  failureCode: string | null = null,
): SendTransferFact => ({ lineId, status, amountMinor, attempt, failureCode });

describe("settleSendOutcome", () => {
  it("is in transit when every transfer was created and they add up to the net", () => {
    const out = settleSendOutcome({
      netMinor: 5000,
      transfers: [t("a", "created", 2000), t("b", "created", 3000)],
      unsentCount: 0,
    });
    expect(out).toMatchObject({ status: "in_transit", sentMinor: 5000, message: "£50.00 sent" });
  });

  it("stays sending while a transfer is pending or its outcome is unknown, whatever else happened", () => {
    for (const status of ["pending", "outcome_unknown"] as const) {
      const out = settleSendOutcome({
        netMinor: 5000,
        transfers: [t("a", status, 2000), t("b", "failed", 3000, 1, "x")],
        unsentCount: 0,
      });
      expect(out.status).toBe("sending");
    }
  });

  it("fails with how much was sent when a transfer was refused", () => {
    const out = settleSendOutcome({
      netMinor: 846_700,
      transfers: [t("a", "created", 752_400), t("b", "failed", 94_300, 1, "balance_insufficient")],
      unsentCount: 0,
    });
    expect(out).toMatchObject({
      status: "failed",
      sentMinor: 752_400,
      refusedCount: 1,
      firstFailureCode: "balance_insufficient",
      message: "£7,524.00 of £8,467.00 sent · 1 transfer not sent",
    });
  });

  it("counts only the latest attempt of a line: a retry that was created clears an earlier refusal", () => {
    const out = settleSendOutcome({
      netMinor: 3000,
      transfers: [t("a", "failed", 3000, 1, "x"), t("a", "created", 3000, 2)],
      unsentCount: 0,
    });
    expect(out).toMatchObject({ status: "in_transit", refusedCount: 0 });
  });

  it("fails for a sale the plan could not send", () => {
    const out = settleSendOutcome({
      netMinor: 5000,
      transfers: [t("a", "created", 2000)],
      unsentCount: 1,
    });
    expect(out).toMatchObject({
      status: "failed",
      message: "£20.00 of £50.00 sent · 1 transfer not sent",
    });
  });

  it("fails with the plan's reason when the plan could not go on", () => {
    const out = settleSendOutcome({
      netMinor: 5000,
      transfers: [],
      unsentCount: 0,
      planRefusal: "Lot 7's payment can fund only £10.00 of its £20.00.",
    });
    expect(out.status).toBe("failed");
    expect(out.message).toContain("£0.00 of £50.00 sent. Lot 7's payment");
  });

  it("fails when what was sent falls short of the net though nothing was refused", () => {
    const out = settleSendOutcome({
      netMinor: 5000,
      transfers: [t("a", "created", 4500)],
      unsentCount: 0,
    });
    expect(out).toMatchObject({ status: "failed" });
    expect(out.message).toContain("still owed");
  });

  it("fails when nothing at all was sent", () => {
    const out = settleSendOutcome({ netMinor: 5000, transfers: [], unsentCount: 0 });
    expect(out.status).toBe("failed");
  });
});
