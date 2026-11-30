import { describe, expect, it } from "vitest";
import { planEditionsForArtwork } from "./edition-allocation.js";
import {
  type CustomLimitedRun,
  DEFAULT_OPEN_RATIO,
  type EditionRunSpec,
  LAX_STANDARD_RUN,
  NO_OPEN_PRINTS,
  type OpenRun,
  type ProofRun,
  RATIO_TIE_ORDER,
  allocateOpenBatch,
  allocationNumbering,
  apportionOpenPrints,
  assertAuthorityWithinOwnership,
  assertFactsEditable,
  assertLinkableToMainRun,
  assertRunSizeEditable,
  assertValidEditionPlan,
  assertValidOpenRatio,
  assertValidRunSpec,
  collectorHoldState,
  defaultCustomAllocation,
  openPeriodTotals,
  openRatioFromArtistPct,
  planCollectorTransfer,
  planEditionRun,
  planOpenEditionBatch,
  printLabel,
  runAllocation,
  runLocks,
  runSize,
  saleAuthorityCap,
  sameOpenRatio,
  upgradeStoredRunSpec,
} from "./edition-run.js";

const custom = (overrides: Partial<CustomLimitedRun> = {}): CustomLimitedRun => ({
  type: "custom_limited",
  size: 40,
  allocation: { buyer: 0, artist: 30, lax: 10 },
  linkedToOriginal: false,
  ...overrides,
});

const open: OpenRun = { type: "open", ratio: { buyer: 0, artist: 50, lax: 50 } };

const proof = (overrides: Partial<ProofRun> = {}): ProofRun => ({
  type: "proof",
  proofType: "ap",
  size: 3,
  owner: "artist",
  mainRunId: "main-1",
  proofsKeptOnMain: 3,
  ...overrides,
});

describe("assertValidRunSpec", () => {
  const rejected: Array<[string, EditionRunSpec, string]> = [
    [
      "size below the minimum",
      custom({ size: 1, allocation: { buyer: 0, artist: 1, lax: 0 } }),
      "between 2 and 500",
    ],
    [
      "size above the maximum",
      custom({ size: 501, allocation: { buyer: 0, artist: 501, lax: 0 } }),
      "between 2 and 500",
    ],
    ["a fractional size", custom({ size: 10.5 }), "between 2 and 500"],
    [
      "a negative count",
      custom({ allocation: { buyer: 0, artist: 45, lax: -5 } }),
      "whole numbers",
    ],
    [
      "a fractional count",
      custom({ allocation: { buyer: 0, artist: 30.5, lax: 9.5 } }),
      "whole numbers",
    ],
    [
      "prints not allocated",
      custom({ allocation: { buyer: 0, artist: 28, lax: 10 } }),
      "2 are not allocated",
    ],
    ["prints over-allocated", custom({ allocation: { buyer: 0, artist: 32, lax: 10 } }), "2 over"],
    [
      "buyer prints without an original",
      custom({ allocation: { buyer: 10, artist: 20, lax: 10 } }),
      "Buyer prints need an original",
    ],
    [
      "no print the artist or LAX can sell",
      custom({ linkedToOriginal: true, allocation: { buyer: 40, artist: 0, lax: 0 } }),
      "artist or LAX",
    ],
    [
      "an open ratio with nothing in it",
      { type: "open", ratio: { buyer: 0, artist: 0, lax: 0 } },
      "at least 1 print",
    ],
    [
      "a fractional open ratio",
      { type: "open", ratio: { buyer: 0, artist: 33.5, lax: 66.5 } },
      "whole numbers",
    ],
    [
      "a negative open ratio",
      { type: "open", ratio: { buyer: -1, artist: 10, lax: 4 } },
      "whole numbers",
    ],
    ["a proof listing larger than the proofs kept", proof({ size: 4 }), "kept 3"],
    ["an empty proof listing", proof({ size: 0 }), "at least one"],
  ];
  it.each(rejected)("rejects %s", (_name, spec, message) => {
    expect(() => assertValidRunSpec(spec)).toThrow(message);
  });

  const accepted: Array<[string, EditionRunSpec]> = [
    ["LAX standard", LAX_STANDARD_RUN],
    ["the smallest custom run", custom({ size: 2, allocation: { buyer: 0, artist: 1, lax: 1 } })],
    [
      "the largest custom run",
      custom({ size: 500, allocation: { buyer: 0, artist: 250, lax: 250 } }),
    ],
    [
      "buyer prints with an original",
      custom({ linkedToOriginal: true, allocation: { buyer: 10, artist: 20, lax: 10 } }),
    ],
    ["an all-artist run", custom({ allocation: { buyer: 0, artist: 40, lax: 0 } })],
    ["an open run", open],
    ["an open run owned by LAX", { type: "open", ratio: { buyer: 0, artist: 0, lax: 1 } }],
    ["the default open run", { type: "open", ratio: DEFAULT_OPEN_RATIO }],
    ["an open run all for the collector", { type: "open", ratio: { buyer: 3, artist: 0, lax: 0 } }],
    ["a proof listing of all proofs kept", proof()],
    ["a companion open run", { type: "companion", mainRunId: "main-1", run: open }],
  ];
  it.each(accepted)("accepts %s", (_name, spec) => {
    expect(() => assertValidRunSpec(spec)).not.toThrow();
  });

  it("validates the run inside a companion", () => {
    expect(() =>
      assertValidRunSpec({ type: "companion", mainRunId: "m", run: custom({ size: 1 }) }),
    ).toThrow("between 2 and 500");
  });
});

describe("planEditionRun", () => {
  it("plans the LAX standard run as 1-24: 10 buyer, 10 artist, 4 LAX", () => {
    const plan = planEditionRun(LAX_STANDARD_RUN);
    expect(plan).toHaveLength(24);
    expect(plan.map((row) => row.editionNumber)).toEqual(
      Array.from({ length: 24 }, (_, i) => i + 1),
    );
    expect(plan.map((row) => row.stockRef)).toEqual(plan.map((row) => row.editionNumber));
    expect(plan.slice(0, 10).every((row) => row.allocation === "original_buyer_entitlement")).toBe(
      true,
    );
    expect(plan.slice(10, 20).every((row) => row.allocation === "artist")).toBe(true);
    expect(plan.slice(20).every((row) => row.allocation === "lax")).toBe(true);
    expect(plan.every((row) => row.proofNumber === null)).toBe(true);
  });

  it("keeps the old entry point identical to the standard spec", () => {
    expect(planEditionsForArtwork(true)).toEqual(planEditionRun(LAX_STANDARD_RUN));
    expect(planEditionsForArtwork(false)).toEqual([]);
  });

  it("numbers a custom run buyers first, then the artist, then LAX", () => {
    const plan = planEditionRun(
      custom({ size: 12, linkedToOriginal: true, allocation: { buyer: 2, artist: 6, lax: 4 } }),
    );
    expect(plan.map((row) => row.allocation)).toEqual([
      ...Array(2).fill("original_buyer_entitlement"),
      ...Array(6).fill("artist"),
      ...Array(4).fill("lax"),
    ]);
    expect(plan.map((row) => row.editionNumber)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
  });

  it("plans a companion like the run it carries", () => {
    expect(planEditionRun({ type: "companion", mainRunId: "m", run: LAX_STANDARD_RUN })).toEqual(
      planEditionRun(LAX_STANDARD_RUN),
    );
    expect(planEditionRun({ type: "companion", mainRunId: "m", run: open })).toEqual([]);
  });

  it("starts an open run with no prints", () => {
    expect(planEditionRun(open)).toEqual([]);
  });

  it("plans proofs with a proof number, no edition number and the listed owner", () => {
    expect(planEditionRun(proof({ size: 2, owner: "lax", proofType: "pp" }))).toEqual([
      { editionNumber: null, stockRef: 1, proofNumber: 1, allocation: "lax" },
      { editionNumber: null, stockRef: 2, proofNumber: 2, allocation: "lax" },
    ]);
  });

  it("refuses to plan an invalid spec", () => {
    expect(() => planEditionRun(custom({ size: 600 }))).toThrow("between 2 and 500");
  });
});

describe("assertValidEditionPlan", () => {
  it("still accepts the standard plan and an empty plan without a spec", () => {
    expect(() => assertValidEditionPlan(planEditionRun(LAX_STANDARD_RUN))).not.toThrow();
    expect(() => assertValidEditionPlan([])).not.toThrow();
  });

  it("checks a plan against its spec", () => {
    const spec = custom({ size: 12, allocation: { buyer: 0, artist: 8, lax: 4 } });
    expect(() => assertValidEditionPlan(planEditionRun(spec), spec)).not.toThrow();
    expect(() => assertValidEditionPlan(planEditionRun(spec), LAX_STANDARD_RUN)).toThrow(
      "Expected 24 editions, got 12",
    );
  });

  it("rejects numbers that skip or repeat", () => {
    const plan = planEditionRun(LAX_STANDARD_RUN);
    const broken = plan.map((row, i) =>
      i === 3 ? { ...row, editionNumber: 5, stockRef: 5 } : row,
    );
    expect(() => assertValidEditionPlan(broken, LAX_STANDARD_RUN)).toThrow("exactly 1–24");
  });

  it("rejects the wrong allocation counts", () => {
    const plan = planEditionRun(LAX_STANDARD_RUN).map((row, i) =>
      i === 0 ? { ...row, allocation: "lax" as const } : row,
    );
    expect(() => assertValidEditionPlan(plan, LAX_STANDARD_RUN)).toThrow("buyer entitlement");
  });

  it("rejects a stock reference that differs from the number", () => {
    const plan = planEditionRun(LAX_STANDARD_RUN).map((row, i) =>
      i === 0 ? { ...row, stockRef: 99 } : row,
    );
    expect(() => assertValidEditionPlan(plan, LAX_STANDARD_RUN)).toThrow("Stock references");
  });

  it("expects an open run to start empty and a proof plan to carry proof numbers", () => {
    expect(() => assertValidEditionPlan(planEditionRun(LAX_STANDARD_RUN), open)).toThrow(
      "no prints",
    );
    expect(() => assertValidEditionPlan(planEditionRun(proof()), proof())).not.toThrow();
    expect(() =>
      assertValidEditionPlan(planEditionRun(LAX_STANDARD_RUN).slice(0, 3), proof()),
    ).toThrow("proof number");
  });
});

describe("open edition batches", () => {
  it("starts from 10 / 10 / 4", () => {
    expect(DEFAULT_OPEN_RATIO).toEqual({ buyer: 10, artist: 10, lax: 4 });
  });

  const STANDARD = DEFAULT_OPEN_RATIO;
  const letters = (sequence: readonly string[]) =>
    sequence.map((holder) => ({ buyer: "C", artist: "A", lax: "L" })[holder]).join("");
  /** Adds the batches one after another, as staff would, carrying the totals forward. */
  const inBatches = (ratio: typeof STANDARD, batches: number[]) => {
    let totals = { ...NO_OPEN_PRINTS };
    const sequence: string[] = [];
    for (const quantity of batches) {
      const result = apportionOpenPrints(ratio, totals, quantity);
      totals = result.totals;
      sequence.push(...result.sequence);
      expect(result.parts.buyer + result.parts.artist + result.parts.lax).toBe(quantity);
    }
    return { totals, sequence };
  };

  it("gives prints 1 to 24 at 10 / 10 / 4 in the order the design sets out", () => {
    const { sequence, totals } = inBatches(STANDARD, [24]);
    // The rule gives print 10 to LAX (shortfalls 4 / 4 / 16), so the totals after 10 prints are
    // 4 / 4 / 2 as #1574 lists them; the letter sequence printed there swaps prints 10 and 11.
    expect(letters(sequence)).toBe("CALCACACALCACALCACACALCA");
    expect(totals).toEqual({ buyer: 10, artist: 10, lax: 4 });
  });

  it.each([
    [1, { buyer: 1, artist: 0, lax: 0 }],
    [2, { buyer: 1, artist: 1, lax: 0 }],
    [3, { buyer: 1, artist: 1, lax: 1 }],
    [5, { buyer: 2, artist: 2, lax: 1 }],
    [10, { buyer: 4, artist: 4, lax: 2 }],
    [24, { buyer: 10, artist: 10, lax: 4 }],
    [48, { buyer: 20, artist: 20, lax: 8 }],
  ])("after %i prints at 10 / 10 / 4 the totals are %j", (quantity, expected) => {
    expect(apportionOpenPrints(STANDARD, NO_OPEN_PRINTS, quantity).totals).toEqual(expected);
  });

  it("gives the same holders whatever the batch sizes: ten batches of one equal one of ten", () => {
    const one = inBatches(STANDARD, [10]);
    const tens = inBatches(STANDARD, Array(10).fill(1));
    expect(tens).toEqual(one);
    expect(inBatches(STANDARD, [3, 7, 1, 13]).sequence).toEqual(inBatches(STANDARD, [24]).sequence);
  });

  it.each([
    [[1], { buyer: 1, artist: 0, lax: 0 }],
    [[1, 1], { buyer: 1, artist: 1, lax: 0 }],
    [[1, 1, 1], { buyer: 1, artist: 1, lax: 1 }],
    [[2, 2, 2], { buyer: 3, artist: 2, lax: 1 }],
    [[3, 3, 3, 3], { buyer: 5, artist: 5, lax: 2 }],
  ])("small batches %j keep the running totals on the ratio: %j", (batches, expected) => {
    expect(inBatches(STANDARD, batches).totals).toEqual(expected);
  });

  it("a run of batches of 1, 2 or 3 never gives one holder everything", () => {
    // Per batch rounding gave every batch of 1 to the collector; cumulatively LAX gets its share.
    for (const size of [1, 2, 3]) {
      const { totals } = inBatches(STANDARD, Array(24).fill(size));
      expect(totals).toEqual({ buyer: 10 * size, artist: 10 * size, lax: 4 * size });
    }
  });

  it("keeps every running total less than one print from its exact share, for any ratio", () => {
    const parts = [0, 1, 2, 3, 4, 5, 7, 10, 13];
    let checked = 0;
    for (const buyer of parts) {
      for (const artist of parts) {
        for (const lax of parts) {
          if (buyer + artist + lax === 0) continue;
          const ratio = { buyer, artist, lax };
          const sum = buyer + artist + lax;
          const { sequence } = apportionOpenPrints(ratio, NO_OPEN_PRINTS, 1000);
          const given = { buyer: 0, artist: 0, lax: 0 };
          let largest = 0;
          sequence.forEach((holder, index) => {
            given[holder] += 1;
            const n = index + 1;
            for (const key of RATIO_TIE_ORDER) {
              largest = Math.max(largest, Math.abs(given[key] - (ratio[key] * n) / sum));
            }
          });
          expect(largest, `ratio ${buyer} / ${artist} / ${lax}`).toBeLessThan(1);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(parts.length ** 3 - 1);
  });

  it("at 10 / 10 / 4 the largest gap from the exact share is two thirds of a print", () => {
    const { sequence } = apportionOpenPrints(STANDARD, NO_OPEN_PRINTS, 240);
    const given = { buyer: 0, artist: 0, lax: 0 };
    let largest = 0;
    sequence.forEach((holder, index) => {
      given[holder] += 1;
      for (const key of RATIO_TIE_ORDER) {
        const gap = Math.abs(given[key] - (STANDARD[key] * (index + 1)) / 24);
        largest = Math.max(largest, gap);
      }
    });
    expect(largest).toBeCloseTo(2 / 3, 10);
  });

  it("breaks ties collector, then artist, then LAX", () => {
    expect(
      letters(apportionOpenPrints({ buyer: 1, artist: 1, lax: 1 }, NO_OPEN_PRINTS, 3).sequence),
    ).toBe("CAL");
    expect(
      letters(apportionOpenPrints({ buyer: 0, artist: 1, lax: 1 }, NO_OPEN_PRINTS, 2).sequence),
    ).toBe("AL");
    expect(
      letters(apportionOpenPrints({ buyer: 1, artist: 0, lax: 1 }, NO_OPEN_PRINTS, 2).sequence),
    ).toBe("CL");
  });

  it("never gives a print to a holder with no part, and never takes one back", () => {
    const ratio = { buyer: 0, artist: 1, lax: 1 };
    // History from before the change: the artist is far ahead. LAX catches up, nothing moves.
    const result = apportionOpenPrints(ratio, { buyer: 5, artist: 9, lax: 1 }, 6);
    expect(result.parts).toEqual({ buyer: 0, artist: 0, lax: 6 });
    expect(result.totals).toEqual({ buyer: 5, artist: 9, lax: 7 });
  });

  it("follows a new ratio from a new period without moving prints already made", () => {
    const before = inBatches(STANDARD, [7]);
    // A ratio change starts the period again: the totals restart from zero.
    const after = apportionOpenPrints({ buyer: 0, artist: 1, lax: 1 }, NO_OPEN_PRINTS, 4);
    expect(before.totals).toEqual({ buyer: 3, artist: 3, lax: 1 });
    expect(after.parts).toEqual({ buyer: 0, artist: 2, lax: 2 });
  });

  it("keeps a migrated run's collector at 0", () => {
    for (const artistPct of [0, 33, 50, 70, 100]) {
      const { totals } = apportionOpenPrints(
        openRatioFromArtistPct(artistPct),
        NO_OPEN_PRINTS,
        100,
      );
      expect(totals).toEqual({ buyer: 0, artist: artistPct, lax: 100 - artistPct });
    }
  });

  it("is the same whichever way the totals are read back from the batches", () => {
    const first = apportionOpenPrints(STANDARD, NO_OPEN_PRINTS, 5);
    // LAX held the collector's 2 for them in the first batch.
    const batches = [{ buyerCount: 0, artistCount: 2, laxCount: 3, heldForBuyerCount: 2 }];
    expect(openPeriodTotals(batches)).toEqual(first.totals);
    expect(apportionOpenPrints(STANDARD, openPeriodTotals(batches), 5)).toEqual(
      apportionOpenPrints(STANDARD, first.totals, 5),
    );
  });

  it("rejects a ratio or a batch it cannot apportion", () => {
    expect(() => assertValidOpenRatio({ buyer: 0, artist: 0, lax: 0 })).toThrow("at least 1");
    expect(() => assertValidOpenRatio({ buyer: 1.5, artist: 1, lax: 1 })).toThrow("whole");
    expect(() => apportionOpenPrints(STANDARD, NO_OPEN_PRINTS, 2.5)).toThrow("whole number");
    expect(() => apportionOpenPrints(STANDARD, { buyer: -1, artist: 0, lax: 0 }, 1)).toThrow(
      "already given",
    );
  });

  it("compares ratios part by part", () => {
    expect(sameOpenRatio(STANDARD, { buyer: 10, artist: 10, lax: 4 })).toBe(true);
    expect(sameOpenRatio(STANDARD, { buyer: 5, artist: 5, lax: 2 })).toBe(false);
  });

  it("holds the collector's part for LAX until the original has sold", () => {
    const parts = { buyer: 8, artist: 8, lax: 4 };
    expect(allocateOpenBatch(parts, { known: false })).toEqual({
      buyer: 0,
      artist: 8,
      lax: 12,
      heldForBuyer: 8,
    });
    expect(allocateOpenBatch(parts, { known: true })).toEqual({
      buyer: 8,
      artist: 8,
      lax: 4,
      heldForBuyer: 0,
    });
  });

  it("plans unnumbered rows from the next stock reference, artist first", () => {
    const plan = planOpenEditionBatch({ firstStockRef: 21, artistCount: 2, laxCount: 1 });
    expect(plan).toEqual([
      { editionNumber: null, stockRef: 21, proofNumber: null, allocation: "artist" },
      { editionNumber: null, stockRef: 22, proofNumber: null, allocation: "artist" },
      { editionNumber: null, stockRef: 23, proofNumber: null, allocation: "lax" },
    ]);
  });

  it("plans the collector's part first: their own prints, or LAX's held for them", () => {
    const own = planOpenEditionBatch({
      firstStockRef: 1,
      buyerCount: 1,
      artistCount: 1,
      laxCount: 1,
    });
    expect(own.map((row) => row.allocation)).toEqual([
      "original_buyer_entitlement",
      "artist",
      "lax",
    ]);
    const held = planOpenEditionBatch({
      firstStockRef: 1,
      artistCount: 1,
      laxCount: 2,
      heldForBuyerCount: 1,
    });
    expect(held).toEqual([
      {
        editionNumber: null,
        stockRef: 1,
        proofNumber: null,
        allocation: "lax",
        heldForBuyer: true,
      },
      { editionNumber: null, stockRef: 2, proofNumber: null, allocation: "artist" },
      { editionNumber: null, stockRef: 3, proofNumber: null, allocation: "lax" },
    ]);
  });

  it.each([
    [{ firstStockRef: 0, artistCount: 1, laxCount: 0 }, "1 or more"],
    [{ firstStockRef: 1, artistCount: 0, laxCount: 0 }, "at least one"],
    [{ firstStockRef: 1, artistCount: -1, laxCount: 3 }, "whole numbers"],
    [{ firstStockRef: 1, artistCount: 1.5, laxCount: 1 }, "whole numbers"],
    [{ firstStockRef: 1, artistCount: 1, laxCount: 1, heldForBuyerCount: 2 }, "LAX must hold"],
    [
      { firstStockRef: 1, buyerCount: 1, artistCount: 1, laxCount: 1, heldForBuyerCount: 1 },
      "not both",
    ],
  ])("rejects the batch %j", (input, message) => {
    expect(() => planOpenEditionBatch(input)).toThrow(message);
  });
});

describe("open edition collector transfer", () => {
  const print = (
    id: string,
    overrides: Partial<Parameters<typeof planCollectorTransfer>[0][number]> = {},
  ) => ({
    id,
    allocation: "lax" as const,
    heldForBuyer: true,
    listingStatus: "authorised",
    ...overrides,
  });

  it("transfers held prints not yet sold, keeps sold ones with LAX, and waits on unpaid orders", () => {
    const plan = planCollectorTransfer([
      print("on-sale"),
      print("not-offered", { listingStatus: "not_authorised" }),
      print("withdrawn", { listingStatus: "withdrawn" }),
      print("sold", { listingStatus: "sold" }),
      print("in-checkout", { listingStatus: "reserved" }),
      print("held-for-order", { listingStatus: "held" }),
    ]);
    expect(plan).toEqual({
      transfer: ["on-sale", "not-offered", "withdrawn"],
      keptByLax: ["sold"],
      awaitingOrder: ["in-checkout", "held-for-order"],
    });
  });

  it("settles a print that waited on its order: released, it transfers; paid, it stays LAX's", () => {
    expect(planCollectorTransfer([print("released", { listingStatus: "authorised" })])).toEqual({
      transfer: ["released"],
      keptByLax: [],
      awaitingOrder: [],
    });
    expect(planCollectorTransfer([print("paid", { listingStatus: "sold" })])).toEqual({
      transfer: [],
      keptByLax: ["paid"],
      awaitingOrder: [],
    });
  });

  it("never touches a print that was not held for the collector", () => {
    expect(
      planCollectorTransfer([
        print("lax-own", { heldForBuyer: false }),
        print("artist", { heldForBuyer: false, allocation: "artist" }),
        print("collector", { heldForBuyer: false, allocation: "original_buyer_entitlement" }),
      ]),
    ).toEqual({ transfer: [], keptByLax: [], awaitingOrder: [] });
  });

  it("is idempotent: once applied, a second plan finds only the prints still in an order", () => {
    const prints = [
      print("a"),
      print("b", { listingStatus: "sold" }),
      print("c"),
      print("d", { listingStatus: "reserved" }),
    ];
    const first = planCollectorTransfer(prints);
    const applied = prints.map((row) => ({
      ...row,
      heldForBuyer: first.awaitingOrder.includes(row.id),
      allocation: first.transfer.includes(row.id)
        ? ("original_buyer_entitlement" as const)
        : row.allocation,
    }));
    expect(first.transfer).toEqual(["a", "c"]);
    expect(first.awaitingOrder).toEqual(["d"]);
    expect(planCollectorTransfer(applied)).toEqual({
      transfer: [],
      keptByLax: [],
      awaitingOrder: ["d"],
    });
  });

  it("names the print's place in the hold", () => {
    const ended = new Date("2026-11-22T12:00:00Z");
    expect(
      collectorHoldState({ allocation: "lax", heldForBuyer: true, collectorHoldEndedAt: null }),
    ).toBe("held_for_collector");
    expect(
      collectorHoldState({
        allocation: "original_buyer_entitlement",
        heldForBuyer: false,
        collectorHoldEndedAt: ended,
      }),
    ).toBe("transferred_to_collector");
    expect(
      collectorHoldState({ allocation: "lax", heldForBuyer: false, collectorHoldEndedAt: ended }),
    ).toBe("kept_by_lax");
    expect(
      collectorHoldState({ allocation: "lax", heldForBuyer: false, collectorHoldEndedAt: null }),
    ).toBeNull();
  });
});

describe("stored open runs from before the collector share", () => {
  it("reads a percent split as the equal ratio, collector 0", () => {
    const legacy = { type: "open", defaultSplit: { artistPct: 60, laxPct: 40 } };
    expect(upgradeStoredRunSpec(legacy as unknown as EditionRunSpec)).toEqual({
      type: "open",
      ratio: { buyer: 0, artist: 60, lax: 40 },
    });
    expect(
      upgradeStoredRunSpec({
        type: "companion",
        mainRunId: "main-1",
        run: legacy,
      } as unknown as EditionRunSpec),
    ).toEqual({
      type: "companion",
      mainRunId: "main-1",
      run: { type: "open", ratio: { buyer: 0, artist: 60, lax: 40 } },
    });
  });

  it("leaves every other run as it is", () => {
    expect(upgradeStoredRunSpec(open)).toBe(open);
    expect(upgradeStoredRunSpec(LAX_STANDARD_RUN)).toBe(LAX_STANDARD_RUN);
  });
});

describe("defaultCustomAllocation", () => {
  it.each([
    [24, { buyer: 10, artist: 10, lax: 4 }],
    [40, { buyer: 17, artist: 17, lax: 6 }],
    [12, { buyer: 5, artist: 5, lax: 2 }],
    [2, { buyer: 1, artist: 1, lax: 0 }],
    [3, { buyer: 1, artist: 1, lax: 1 }],
    [500, { buyer: 208, artist: 208, lax: 84 }],
  ])("scales the standard split to %i prints", (size, expected) => {
    const result = defaultCustomAllocation(size);
    expect(result).toEqual(expected);
    expect(result.buyer + result.artist + result.lax).toBe(size);
  });
});

describe("allocationNumbering", () => {
  it("lists the number range of each owner and leaves out empty groups", () => {
    expect(allocationNumbering({ buyer: 10, artist: 10, lax: 4 })).toEqual([
      { allocation: "original_buyer_entitlement", from: 1, to: 10 },
      { allocation: "artist", from: 11, to: 20 },
      { allocation: "lax", from: 21, to: 24 },
    ]);
    expect(allocationNumbering({ buyer: 0, artist: 30, lax: 10 })).toEqual([
      { allocation: "artist", from: 1, to: 30 },
      { allocation: "lax", from: 31, to: 40 },
    ]);
  });
});

describe("runSize and runAllocation", () => {
  it("reads size and allocation from every kind of run", () => {
    expect(runSize(LAX_STANDARD_RUN)).toBe(24);
    expect(runSize(custom())).toBe(40);
    expect(runSize(open)).toBeNull();
    expect(runSize(proof())).toBe(3);
    expect(runSize({ type: "companion", mainRunId: "m", run: custom() })).toBe(40);
    expect(runAllocation(LAX_STANDARD_RUN)).toEqual({ buyer: 10, artist: 10, lax: 4 });
    expect(runAllocation(open)).toBeNull();
    expect(runAllocation(proof({ owner: "lax" }))).toEqual({ buyer: 0, artist: 0, lax: 3 });
  });
});

describe("printLabel", () => {
  const print = { editionNumber: null, proofNumber: null, stockRef: 1 };
  it.each([
    ["a numbered print", { ...print, editionNumber: 7, stockRef: 7 }, LAX_STANDARD_RUN, "7/24"],
    ["a print in a custom run", { ...print, editionNumber: 31, stockRef: 31 }, custom(), "31/40"],
    ["a proof", { ...print, proofNumber: 2, stockRef: 2 }, proof(), "AP 2/3"],
    ["a printer's proof", { ...print, proofNumber: 1 }, proof({ proofType: "pp" }), "PP 1/3"],
    ["an open print", { ...print, stockRef: 21 }, open, "OE-0021"],
    ["a large open stock reference", { ...print, stockRef: 12345 }, open, "OE-12345"],
    [
      "a print in a companion run",
      { ...print, editionNumber: 3, stockRef: 3 },
      { type: "companion", mainRunId: "m", run: LAX_STANDARD_RUN } as EditionRunSpec,
      "3/24",
    ],
  ])("labels %s", (_name, identity, run, expected) => {
    expect(printLabel(identity, run)).toBe(expected);
  });
});

describe("linked listings", () => {
  const main = { role: "main" as const, artistId: "a1", imageKey: "img-1" };
  it("accepts a main run by the same artist with the same image", () => {
    expect(() =>
      assertLinkableToMainRun({ artistId: "a1", imageKey: "img-1" }, main),
    ).not.toThrow();
  });
  it.each([
    [
      { artistId: "a1", imageKey: "img-1" },
      { ...main, role: "proof" as const },
      "linked to a proof",
    ],
    [{ artistId: "a2", imageKey: "img-1" }, main, "same artist"],
    [{ artistId: "a1", imageKey: "img-2" }, main, "same image"],
    [{ artistId: "a1", imageKey: null }, { ...main, imageKey: null }, "same image"],
  ])("rejects %j linked to %j", (listing, target, message) => {
    expect(() => assertLinkableToMainRun(listing, target)).toThrow(message);
  });
});

describe("locks and sale authority", () => {
  it.each([
    [
      { printsAuthorised: 0, paidOrders: 0 },
      { sizeAndAllocationLocked: false, factsLocked: false },
    ],
    [
      { printsAuthorised: 4, paidOrders: 0 },
      { sizeAndAllocationLocked: true, factsLocked: false },
    ],
    [
      { printsAuthorised: 4, paidOrders: 1 },
      { sizeAndAllocationLocked: true, factsLocked: true },
    ],
  ])("locks for %j", (usage, expected) => {
    expect(runLocks(usage)).toEqual(expected);
  });

  it("explains each lock", () => {
    expect(() => assertRunSizeEditable({ printsAuthorised: 1, paidOrders: 0 })).toThrow(
      "run is fixed",
    );
    expect(() => assertRunSizeEditable({ printsAuthorised: 0, paidOrders: 0 })).not.toThrow();
    expect(() => assertFactsEditable({ printsAuthorised: 5, paidOrders: 0 })).not.toThrow();
    expect(() => assertFactsEditable({ printsAuthorised: 5, paidOrders: 1 })).toThrow(
      "facts are fixed",
    );
  });

  it("caps sale authority at the prints the owner holds", () => {
    expect(saleAuthorityCap(30)).toBe(30);
    expect(saleAuthorityCap(-1)).toBe(0);
    expect(() => assertAuthorityWithinOwnership(30, 30)).not.toThrow();
    expect(() => assertAuthorityWithinOwnership(0, 4)).not.toThrow();
    expect(() => assertAuthorityWithinOwnership(31, 30)).toThrow("at most 30");
    expect(() => assertAuthorityWithinOwnership(-1, 30)).toThrow("at most 30");
  });
});
