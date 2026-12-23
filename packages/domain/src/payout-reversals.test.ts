import { describe, expect, it } from "vitest";
import {
  moneyReceivedRefusal,
  payoutReversalState,
  planReversals,
  recoveryBeyondDebt,
  recoveryRefusal,
  splitRecovery,
} from "./payout-reversals.js";

const none = new Set<string>();

describe("planReversals", () => {
  it("records a partial reversal as partial", () => {
    const plan = planReversals({
      transferMinor: 500_000,
      reversedMinor: 0,
      listed: [{ id: "trr_1", amountMinor: 30_000 }],
      recordedIds: none,
    });
    expect(plan).toEqual({
      ok: true,
      alreadyCounted: [],
      fresh: [{ id: "trr_1", amountMinor: 30_000 }],
      reversedMinor: 30_000,
    });
  });

  it("adds a second reversal to the first", () => {
    const plan = planReversals({
      transferMinor: 500_000,
      reversedMinor: 30_000,
      listed: [
        { id: "trr_1", amountMinor: 30_000 },
        { id: "trr_2", amountMinor: 20_000 },
      ],
      recordedIds: new Set(["trr_1"]),
    });
    expect(plan).toEqual({
      ok: true,
      alreadyCounted: [],
      fresh: [{ id: "trr_2", amountMinor: 20_000 }],
      reversedMinor: 50_000,
    });
  });

  it("adds nothing for a reversal already recorded", () => {
    const plan = planReversals({
      transferMinor: 500_000,
      reversedMinor: 30_000,
      listed: [{ id: "trr_1", amountMinor: 30_000 }],
      recordedIds: new Set(["trr_1"]),
    });
    expect(plan).toEqual({ ok: true, alreadyCounted: [], fresh: [], reversedMinor: 30_000 });
  });

  it("counts a reversal listed twice once", () => {
    const plan = planReversals({
      transferMinor: 500_000,
      reversedMinor: 0,
      listed: [
        { id: "trr_1", amountMinor: 100 },
        { id: "trr_1", amountMinor: 100 },
      ],
      recordedIds: none,
    });
    expect(plan).toMatchObject({ ok: true, reversedMinor: 100 });
  });

  it("converges when a later event arrives first", () => {
    const plan = planReversals({
      transferMinor: 1_000,
      reversedMinor: 0,
      listed: [
        { id: "trr_1", amountMinor: 400 },
        { id: "trr_2", amountMinor: 600 },
      ],
      recordedIds: none,
    });
    expect(plan).toMatchObject({ ok: true, reversedMinor: 1_000 });
  });

  it("refuses reversals that come to more than the transfer", () => {
    expect(
      planReversals({
        transferMinor: 1_000,
        reversedMinor: 700,
        listed: [{ id: "trr_9", amountMinor: 400 }],
        recordedIds: none,
      }),
    ).toEqual({ ok: false, code: "over_reversed", reversalId: "trr_9" });
  });

  it("refuses an amount that is not a positive whole number of pence", () => {
    for (const amountMinor of [0, -5, 1.5, Number.NaN]) {
      expect(
        planReversals({
          transferMinor: 1_000,
          reversedMinor: 0,
          listed: [{ id: "trr_1", amountMinor }],
          recordedIds: none,
        }),
      ).toMatchObject({ ok: false, code: "invalid_amount" });
    }
  });
});

describe("planReversals on a transfer backfilled with reversals already counted", () => {
  const old = { id: "trr_old", amountMinor: 30_000, created: 1_000 };
  const fresh = { id: "trr_new", amountMinor: 20_000, created: 2_000 };

  it("treats the oldest reversals that make up the unrecorded total as already counted", () => {
    const plan = planReversals({
      transferMinor: 100_000,
      reversedMinor: 30_000,
      unrecordedMinor: 30_000,
      listed: [fresh, old],
      recordedIds: none,
    });
    expect(plan).toEqual({
      ok: true,
      alreadyCounted: [old],
      fresh: [fresh],
      reversedMinor: 50_000,
    });
  });

  it("does not throw over_reversed when the old and new reversals together make the whole transfer", () => {
    const plan = planReversals({
      transferMinor: 50_000,
      reversedMinor: 30_000,
      unrecordedMinor: 30_000,
      listed: [old, fresh],
      recordedIds: none,
    });
    expect(plan).toMatchObject({ ok: true, reversedMinor: 50_000 });
  });

  it("refuses when the oldest reversals do not add up to the unrecorded total", () => {
    expect(
      planReversals({
        transferMinor: 100_000,
        reversedMinor: 25_000,
        unrecordedMinor: 25_000,
        listed: [old, fresh],
        recordedIds: none,
      }),
    ).toMatchObject({ ok: false, code: "unaccounted_reversal" });
    expect(
      planReversals({
        transferMinor: 100_000,
        reversedMinor: 90_000,
        unrecordedMinor: 90_000,
        listed: [old],
        recordedIds: none,
      }),
    ).toMatchObject({ ok: false, code: "unaccounted_reversal" });
  });

  it("never counts a reversal staff asked for as one counted before, whatever its time", () => {
    const staff = { id: "trr_staff", amountMinor: 20_000, created: 500, requestId: "req_1" };
    expect(
      planReversals({
        transferMinor: 100_000,
        reversedMinor: 30_000,
        unrecordedMinor: 30_000,
        listed: [staff, old],
        recordedIds: none,
      }),
    ).toEqual({ ok: true, alreadyCounted: [old], fresh: [staff], reversedMinor: 50_000 });
    // With nothing but the staff reversal to explain the gap, the gap stays unexplained.
    expect(
      planReversals({
        transferMinor: 100_000,
        reversedMinor: 20_000,
        unrecordedMinor: 20_000,
        listed: [staff],
        recordedIds: none,
      }),
    ).toMatchObject({ ok: false, code: "unaccounted_reversal" });
  });

  it("refuses when Stripe's creation times are missing, as it cannot tell which are old", () => {
    expect(
      planReversals({
        transferMinor: 100_000,
        reversedMinor: 30_000,
        unrecordedMinor: 30_000,
        listed: [{ id: "trr_x", amountMinor: 30_000 }],
        recordedIds: none,
      }),
    ).toMatchObject({ ok: false, code: "unaccounted_reversal" });
  });
});

describe("splitRecovery and recoveryBeyondDebt", () => {
  it("matches a reversal up to what is owed and leaves the rest unmatched", () => {
    expect(splitRecovery(30_000, 30_000)).toEqual({ matchedMinor: 30_000, unmatchedMinor: 0 });
    expect(splitRecovery(30_000, 10_000)).toEqual({ matchedMinor: 10_000, unmatchedMinor: 20_000 });
    expect(splitRecovery(30_000, 0)).toEqual({ matchedMinor: 0, unmatchedMinor: 30_000 });
    expect(splitRecovery(30_000, -500)).toEqual({ matchedMinor: 0, unmatchedMinor: 30_000 });
  });

  it("calls recovered money beyond the debt a credit", () => {
    expect(recoveryBeyondDebt(30_000, 30_000)).toBe(0);
    expect(recoveryBeyondDebt(35_000, 30_000)).toBe(5_000);
    expect(recoveryBeyondDebt(100, 0)).toBe(100);
  });
});

describe("payoutReversalState", () => {
  it("is none when nothing was reversed, or nothing was sent", () => {
    expect(payoutReversalState([{ amountMinor: 500, reversedMinor: 0 }]).state).toBe("none");
    expect(payoutReversalState([]).state).toBe("none");
    expect(payoutReversalState([{ amountMinor: 0, reversedMinor: 0 }]).state).toBe("none");
  });

  it("is partial while any of the money is left", () => {
    expect(
      payoutReversalState([
        { amountMinor: 500_000, reversedMinor: 30_000 },
        { amountMinor: 100, reversedMinor: 0 },
      ]),
    ).toEqual({ state: "partial", reversedMinor: 30_000, remainingMinor: 470_100 });
  });

  it("is partial when one transfer is fully reversed and another is not", () => {
    expect(
      payoutReversalState([
        { amountMinor: 1_000, reversedMinor: 1_000 },
        { amountMinor: 2_000, reversedMinor: 0 },
      ]).state,
    ).toBe("partial");
  });

  it("is full only when every transfer is reversed in full", () => {
    expect(
      payoutReversalState([
        { amountMinor: 1_000, reversedMinor: 1_000 },
        { amountMinor: 2_000, reversedMinor: 2_000 },
      ]),
    ).toEqual({ state: "full", reversedMinor: 3_000, remainingMinor: 0 });
  });
});

describe("recoveryRefusal", () => {
  it("allows up to what is owed", () => {
    expect(recoveryRefusal({ owedMinor: 30_000, amountMinor: 30_000 })).toBeNull();
    expect(
      recoveryRefusal({ owedMinor: 30_000, amountMinor: 10_000, transferLeftMinor: 10_000 }),
    ).toBeNull();
  });

  it("refuses when nothing is owed", () => {
    expect(recoveryRefusal({ owedMinor: 0, amountMinor: 100 })?.code).toBe("nothing_owed");
    expect(recoveryRefusal({ owedMinor: -500, amountMinor: 100 })?.code).toBe("nothing_owed");
  });

  it("refuses more than is owed", () => {
    expect(recoveryRefusal({ owedMinor: 30_000, amountMinor: 30_001 })).toEqual({
      code: "more_than_owed",
      message: "The seller owes £300.00. Enter that or less.",
    });
  });

  it("refuses more than the transfer has left", () => {
    expect(
      recoveryRefusal({ owedMinor: 30_000, amountMinor: 20_000, transferLeftMinor: 5_000 })?.code,
    ).toBe("more_than_transfer_left");
  });

  it("refuses an amount that is not positive pence", () => {
    for (const amountMinor of [0, -1, 2.5]) {
      expect(recoveryRefusal({ owedMinor: 100, amountMinor })?.code).toBe("invalid_amount");
    }
  });
});

describe("moneyReceivedRefusal", () => {
  const ok = {
    method: "bank_transfer" as const,
    methodOther: null,
    reference: "FPS 20261201 NORTHBANK",
    receivedOn: "2026-12-01",
    today: "2026-12-06",
    note: null,
  };

  it("accepts a dated, referenced receipt", () => {
    expect(moneyReceivedRefusal(ok)).toBeNull();
    expect(moneyReceivedRefusal({ ...ok, receivedOn: "2026-12-06" })).toBeNull();
  });

  it("needs a reference of 3 to 100 characters", () => {
    expect(moneyReceivedRefusal({ ...ok, reference: " ab " })?.code).toBe("reference_invalid");
    expect(moneyReceivedRefusal({ ...ok, reference: "x".repeat(101) })?.code).toBe(
      "reference_invalid",
    );
  });

  it("needs a real day that is not in the future", () => {
    expect(moneyReceivedRefusal({ ...ok, receivedOn: "2026-02-30" })?.code).toBe("date_invalid");
    expect(moneyReceivedRefusal({ ...ok, receivedOn: "yesterday" })?.code).toBe("date_invalid");
    expect(moneyReceivedRefusal({ ...ok, receivedOn: "2026-12-07" })?.code).toBe("date_in_future");
  });

  it("describes Other, and only Other", () => {
    expect(moneyReceivedRefusal({ ...ok, method: "other" })?.code).toBe("method_other_required");
    expect(moneyReceivedRefusal({ ...ok, method: "other", methodOther: "Cash" })).toBeNull();
    expect(moneyReceivedRefusal({ ...ok, methodOther: "Cash" })?.code).toBe(
      "method_other_unexpected",
    );
  });

  it("limits the note", () => {
    expect(moneyReceivedRefusal({ ...ok, note: "n".repeat(501) })?.code).toBe("note_too_long");
  });
});
