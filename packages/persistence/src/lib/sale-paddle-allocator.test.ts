import { describe, expect, it } from "vitest";
import {
  type ISalePaddleLedger,
  type PaddleRegistrationState,
  type PaddleReleaseReason,
  SalePaddleConflictError,
  SalePaddleExhaustedError,
  SalePaddleRegistrationNotFoundError,
  SalePaddleTakenError,
} from "../interfaces/sale-paddle-allocator.js";
import { SALE_PADDLE_MAX_ATTEMPTS, SalePaddleAllocator } from "./sale-paddle-allocator.js";

type LedgerRow = { registrationId: string | null; releasedReason: PaddleReleaseReason | null };

/** An in-memory sale: the ledger, the registrations and the order things were done in. */
class FakeSale {
  readonly ledger = new Map<number, LedgerRow>();
  readonly registrations = new Map<string, PaddleRegistrationState>();
  readonly calls: string[] = [];
  /** Conflicts to raise from the next `hold` calls, to stand in for a lost race. */
  holdConflicts = 0;

  register(id: string, state: Partial<PaddleRegistrationState> = {}): void {
    this.registrations.set(id, {
      saleId: "sale-1",
      userId: `user-${id}`,
      paddleNumber: null,
      preferredPaddleNumber: null,
      ...state,
    });
    if (state.paddleNumber != null) {
      this.ledger.set(state.paddleNumber, { registrationId: id, releasedReason: null });
    }
  }

  /** What the previous release does: change a registration's paddle and leave the ledger alone. */
  oldCodeSets(id: string, paddleNumber: number | null): void {
    const state = this.registrations.get(id);
    if (state) this.registrations.set(id, { ...state, paddleNumber });
  }

  open(): ISalePaddleLedger {
    const sale = this;
    const ledger: ISalePaddleLedger = {
      async lockSale(saleId) {
        sale.calls.push(`lock:${saleId}`);
      },
      async attempt(work) {
        sale.calls.push("attempt");
        return work(ledger);
      },
      async readRegistration(id) {
        const state = sale.registrations.get(id);
        return state ? { ...state } : null;
      },
      async isAvailable(_saleId, n, registrationId, countOwnAsHeld = false) {
        const held = sale.ledger.get(n);
        if (held && (countOwnAsHeld || held.registrationId !== registrationId)) return false;
        return ![...sale.registrations].some(
          ([id, r]) => id !== registrationId && r.paddleNumber === n,
        );
      },
      async lowestAvailable(saleId, minimum, maximum, registrationId, countOwnAsHeld = false) {
        for (let n = minimum; n <= maximum; n++) {
          if (countOwnAsHeld && sale.ledger.get(n)?.registrationId === registrationId) continue;
          if (await ledger.isAvailable(saleId, n, registrationId)) return n;
        }
        return null;
      },
      async hold(_saleId, n, registrationId) {
        if (sale.holdConflicts > 0) {
          sale.holdConflicts -= 1;
          throw new SalePaddleConflictError();
        }
        const held = sale.ledger.get(n);
        if (held && held.registrationId !== registrationId) throw new SalePaddleConflictError();
        sale.ledger.set(n, { registrationId, releasedReason: null });
      },
      async releaseRegistration(registrationId, reason) {
        for (const [n, row] of sale.ledger) {
          if (row.registrationId === registrationId && row.releasedReason == null) {
            sale.ledger.set(n, { ...row, releasedReason: reason });
          }
        }
      },
      async reconcile(saleId) {
        sale.calls.push(`reconcile:${saleId}`);
        for (const [n, row] of sale.ledger) {
          const registration = row.registrationId && sale.registrations.get(row.registrationId);
          if (registration && row.releasedReason == null && registration.paddleNumber !== n) {
            sale.ledger.set(n, {
              ...row,
              releasedReason: registration.paddleNumber == null ? "cleared" : "changed",
            });
          }
        }
        for (const [id, registration] of sale.registrations) {
          const n = registration.paddleNumber;
          if (n == null) continue;
          const row = sale.ledger.get(n);
          if (!row) sale.ledger.set(n, { registrationId: id, releasedReason: null });
          else if (row.registrationId === id && row.releasedReason != null) {
            sale.ledger.set(n, { registrationId: id, releasedReason: null });
          }
        }
      },
      async setRegistrationPaddle(id, n) {
        const state = sale.registrations.get(id);
        if (state) sale.registrations.set(id, { ...state, paddleNumber: n });
      },
      async rememberPreferred(userId, n) {
        sale.calls.push(`prefer:${n}`);
        for (const [id, r] of sale.registrations) {
          if (r.userId === userId) sale.registrations.set(id, { ...r, preferredPaddleNumber: n });
        }
      },
      isConflict: (error) => error instanceof SalePaddleConflictError,
    };
    return ledger;
  }
}

function setup() {
  const sale = new FakeSale();
  const allocator = new SalePaddleAllocator<null>(() => sale.open());
  const allocate = (registrationId: string, requested?: number | null) =>
    allocator.allocate(null, { saleId: "sale-1", registrationId, requested });
  return { sale, allocator, allocate };
}

describe("SalePaddleAllocator.allocate", () => {
  it("starts at 100 and hands out the lowest number the sale has never held", async () => {
    const { sale, allocate } = setup();
    for (const id of ["a", "b", "c"]) sale.register(id);
    expect((await allocate("a")).paddleNumber).toBe(100);
    expect((await allocate("b")).paddleNumber).toBe(101);
    expect((await allocate("c")).paddleNumber).toBe(102);
  });

  it("fills a gap that was never held, so one high number does not push everyone past it", async () => {
    const { sale, allocate } = setup();
    sale.register("high", { paddleNumber: 1042 });
    sale.register("next");
    expect((await allocate("next")).paddleNumber).toBe(100);
  });

  it("never reuses a number that was held and then cleared", async () => {
    const { sale, allocator, allocate } = setup();
    sale.register("a");
    sale.register("b");
    expect((await allocate("a")).paddleNumber).toBe(100);
    await allocator.clear(null, "a");
    expect(sale.registrations.get("a")?.paddleNumber).toBeNull();
    expect(sale.ledger.get(100)).toEqual({ registrationId: "a", releasedReason: "cleared" });
    expect((await allocate("b")).paddleNumber).toBe(101);
  });

  it("never reuses a number its holder swapped away from", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    sale.register("b");
    await allocate("a");
    expect(await allocate("a", 150)).toEqual({ paddleNumber: 150, outcome: "changed" });
    expect(sale.ledger.get(100)).toEqual({ registrationId: "a", releasedReason: "changed" });
    expect((await allocate("b")).paddleNumber).toBe(101);
    await expect(allocate("b", 100)).rejects.toBeInstanceOf(SalePaddleTakenError);
  });

  it("gives a bidder their own released number back", async () => {
    const { sale, allocator, allocate } = setup();
    sale.register("a", { preferredPaddleNumber: 100 });
    await allocate("a");
    await allocator.clear(null, "a");
    expect(await allocate("a")).toEqual({ paddleNumber: 100, outcome: "assigned" });
    expect(sale.ledger.get(100)).toEqual({ registrationId: "a", releasedReason: null });
  });

  it("keeps the number a registration holds, and reports it as kept", async () => {
    const { sale, allocate } = setup();
    sale.register("a", { paddleNumber: 120, preferredPaddleNumber: 120 });
    expect(await allocate("a")).toEqual({ paddleNumber: 120, outcome: "kept" });
    expect(await allocate("a", 120)).toEqual({ paddleNumber: 120, outcome: "kept" });
  });

  it("reuses the bidder's last number when it is free in this sale", async () => {
    const { sale, allocate } = setup();
    sale.register("a", { preferredPaddleNumber: 147 });
    expect(await allocate("a")).toEqual({ paddleNumber: 147, outcome: "assigned" });
  });

  it("falls back to the lowest free number when the preferred one is taken or below the minimum", async () => {
    const { sale, allocate } = setup();
    sale.register("holder", { paddleNumber: 147 });
    sale.register("a", { preferredPaddleNumber: 147 });
    sale.register("b", { preferredPaddleNumber: 7 });
    expect((await allocate("a")).paddleNumber).toBe(100);
    expect((await allocate("b")).paddleNumber).toBe(101);
  });

  it("remembers the number as the bidder's last, unless it already is", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    sale.register("b", { paddleNumber: 130, preferredPaddleNumber: 130 });
    await allocate("a");
    await allocate("b");
    expect(sale.registrations.get("a")?.preferredPaddleNumber).toBe(100);
    expect(sale.calls.filter((c) => c.startsWith("prefer:"))).toEqual(["prefer:100"]);
  });

  it("takes a requested number that is free, and refuses one held by someone else", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    sale.register("b", { paddleNumber: 205 });
    await expect(allocate("a", 205)).rejects.toBeInstanceOf(SalePaddleTakenError);
    expect(await allocate("a", 206)).toEqual({ paddleNumber: 206, outcome: "assigned" });
  });

  it("refuses a requested number outside 100 to 99999, or not a whole number", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    await expect(allocate("a", 99)).rejects.toBeInstanceOf(RangeError);
    await expect(allocate("a", 100.5)).rejects.toBeInstanceOf(RangeError);
    await expect(allocate("a", 100000)).rejects.toBeInstanceOf(RangeError);
    await expect(allocate("a", 2147483647)).rejects.toBeInstanceOf(RangeError);
    expect(await allocate("a", 99999)).toEqual({ paddleNumber: 99999, outcome: "assigned" });
  });

  it("says so when every number in the range has been used", async () => {
    const { sale, allocate } = setup();
    for (let n = 100; n <= 99999; n++)
      sale.ledger.set(n, { registrationId: null, releasedReason: "cleared" });
    sale.register("a");
    await expect(allocate("a")).rejects.toBeInstanceOf(SalePaddleExhaustedError);
  });

  describe("when the previous release has changed registrations without the ledger", () => {
    it("records the number a registration holds that the ledger lacks, so it is never given away", async () => {
      const { sale, allocator, allocate } = setup();
      sale.register("a", { paddleNumber: 120 });
      sale.register("b");
      sale.oldCodeSets("a", 135);

      expect(await allocate("a")).toEqual({ paddleNumber: 135, outcome: "kept" });
      expect(sale.ledger.get(120)).toEqual({ registrationId: "a", releasedReason: "changed" });
      expect(sale.ledger.get(135)).toEqual({ registrationId: "a", releasedReason: null });

      await allocator.clear(null, "a");
      expect(sale.ledger.get(135)).toEqual({ registrationId: "a", releasedReason: "cleared" });
      expect((await allocate("b")).paddleNumber).toBe(100);
      await expect(allocate("b", 135)).rejects.toBeInstanceOf(SalePaddleTakenError);
    });

    it("clears a registration whose current number the ledger never saw", async () => {
      const { sale, allocator, allocate } = setup();
      sale.register("a", { paddleNumber: 120 });
      sale.register("b");
      sale.oldCodeSets("a", 135);

      await allocator.clear(null, "a");

      expect(sale.registrations.get("a")?.paddleNumber).toBeNull();
      expect(sale.ledger.get(120)?.releasedReason).toBe("changed");
      expect(sale.ledger.get(135)?.releasedReason).toBe("cleared");
      await expect(allocate("b", 135)).rejects.toBeInstanceOf(SalePaddleTakenError);
    });

    it("assigns after the old code cleared a number, without a lockout", async () => {
      const { sale, allocate } = setup();
      sale.register("a", { paddleNumber: 120, preferredPaddleNumber: 135 });
      sale.oldCodeSets("a", null);

      expect(await allocate("a")).toEqual({ paddleNumber: 135, outcome: "assigned" });
      expect(sale.ledger.get(120)).toEqual({ registrationId: "a", releasedReason: "cleared" });
      expect(sale.ledger.get(135)).toEqual({ registrationId: "a", releasedReason: null });
    });

    it("gives a number back to the registration whose own released row it was", async () => {
      const { sale, allocate } = setup();
      sale.register("a");
      await allocate("a");
      sale.registrations.set("a", {
        ...(sale.registrations.get("a") as never),
        paddleNumber: null,
      });
      await allocate("a", 150);
      sale.oldCodeSets("a", 100);

      expect(await allocate("a")).toEqual({ paddleNumber: 100, outcome: "kept" });
      expect(sale.ledger.get(100)).toEqual({ registrationId: "a", releasedReason: null });
      expect(sale.ledger.get(150)?.releasedReason).toBe("changed");
    });

    it("reconciles under the sale lock before it picks", async () => {
      const { sale, allocate } = setup();
      sale.register("a");
      await allocate("a");
      expect(sale.calls.indexOf("lock:sale-1")).toBeLessThan(
        sale.calls.indexOf("reconcile:sale-1"),
      );
    });
  });

  it("takes the sale lock before it reads anything", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    await allocate("a");
    expect(sale.calls.slice(0, 2)).toEqual(["lock:sale-1", "attempt"]);
  });

  it("picks again when a write loses a race, and gives up after the attempts are used", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    sale.holdConflicts = 1;
    expect((await allocate("a")).paddleNumber).toBe(100);

    sale.register("b");
    sale.holdConflicts = SALE_PADDLE_MAX_ATTEMPTS;
    await expect(allocate("b")).rejects.toBeInstanceOf(SalePaddleTakenError);
    expect(sale.calls.filter((c) => c === "attempt")).toHaveLength(
      1 + 1 + SALE_PADDLE_MAX_ATTEMPTS,
    );
  });

  it("does not retry a requested number that lost a race: it is taken", async () => {
    const { sale, allocate } = setup();
    sale.register("a");
    sale.holdConflicts = 1;
    await expect(allocate("a", 150)).rejects.toBeInstanceOf(SalePaddleTakenError);
    expect(sale.calls.filter((c) => c === "attempt")).toHaveLength(1);
  });

  it("lets errors that are not conflicts through", async () => {
    const { allocate } = setup();
    await expect(allocate("missing")).rejects.toBeInstanceOf(SalePaddleRegistrationNotFoundError);
  });

  it("refuses a registration of another sale", async () => {
    const { sale, allocator } = setup();
    sale.register("a", { saleId: "sale-2" });
    await expect(
      allocator.allocate(null, { saleId: "sale-1", registrationId: "a" }),
    ).rejects.toBeInstanceOf(SalePaddleRegistrationNotFoundError);
  });
});

describe("SalePaddleAllocator.clear", () => {
  it("does nothing for a registration without a paddle or one that does not exist", async () => {
    const { sale, allocator } = setup();
    sale.register("a");
    await allocator.clear(null, "a");
    await allocator.clear(null, "missing");
    expect(sale.ledger.size).toBe(0);
  });
});

describe("SalePaddleAllocator.lockSale", () => {
  it("takes the sale lock on its own, for callers that lock rows first", async () => {
    const { sale, allocator } = setup();
    await allocator.lockSale(null, "sale-9");
    expect(sale.calls).toEqual(["lock:sale-9"]);
  });
});

describe("SalePaddleAllocator.allocate with replaceCurrent", () => {
  const replace = (allocator: SalePaddleAllocator<null>, registrationId: string) =>
    allocator.allocate(null, { saleId: "sale-1", registrationId, replaceCurrent: true });

  it("gives a registration that holds a number a different one", async () => {
    const { sale, allocator } = setup();
    sale.register("a", { paddleNumber: 100 });
    const result = await replace(allocator, "a");
    expect(result).toEqual({ paddleNumber: 101, outcome: "changed" });
    expect(sale.ledger.get(100)).toEqual({ registrationId: "a", releasedReason: "changed" });
    expect(sale.registrations.get("a")?.paddleNumber).toBe(101);
  });

  it("never goes back to a number the registration gave up earlier", async () => {
    const { sale, allocator } = setup();
    sale.register("a", { paddleNumber: 100 });
    await replace(allocator, "a");
    const second = await replace(allocator, "a");
    expect(second.paddleNumber).toBe(102);
  });

  it("refuses a staff-typed change back to a number the registration gave up", async () => {
    const { sale, allocator } = setup();
    sale.register("a", { paddleNumber: 100 });
    await replace(allocator, "a");
    await expect(
      allocator.allocate(null, {
        saleId: "sale-1",
        registrationId: "a",
        requested: 100,
        replaceCurrent: true,
      }),
    ).rejects.toBeInstanceOf(SalePaddleTakenError);
    expect(sale.registrations.get("a")?.paddleNumber).toBe(101);
  });

  it("gives a registration without a number its first one as usual", async () => {
    const { sale, allocator } = setup();
    sale.register("a");
    expect(await replace(allocator, "a")).toEqual({ paddleNumber: 100, outcome: "assigned" });
  });

  it("keeps the current number when staff type that same number", async () => {
    const { sale, allocator } = setup();
    sale.register("a", { paddleNumber: 150 });
    const result = await allocator.allocate(null, {
      saleId: "sale-1",
      registrationId: "a",
      requested: 150,
      replaceCurrent: true,
    });
    expect(result).toEqual({ paddleNumber: 150, outcome: "kept" });
  });
});
