import { describe, expect, it, vi } from "vitest";
import { pickForYouRow } from "./for-you";
import type { HomeLotCard } from "./types";

type L = { id: string };
const card = (l: L) => ({ id: l.id }) as HomeLotCard;
const lots = (n: number, p: string): L[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${p}${i}` }));
const interest = (id: string, department: string) => ({ categoryId: id, department });

describe("pickForYouRow", () => {
  it("shows nothing when the buyer has no interests", async () => {
    const lotsFor = vi.fn();
    expect(await pickForYouRow([], lotsFor, card)).toBeNull();
    expect(lotsFor).not.toHaveBeenCalled();
  });

  it("shows nothing when every interest has fewer than 4 lots", async () => {
    const byId: Record<string, L[]> = { a: lots(3, "a"), b: lots(0, "b") };
    const row = await pickForYouRow(
      [interest("a", "Paintings"), interest("b", "Prints")],
      async (i) => byId[i.categoryId] ?? [],
      card,
    );
    expect(row).toBeNull();
  });

  it("uses the first interest, in the buyer's order, that has 4 or more lots", async () => {
    const byId: Record<string, L[]> = { a: lots(2, "a"), b: lots(4, "b"), c: lots(8, "c") };
    const lotsFor = vi.fn(async (i: { categoryId: string }) => byId[i.categoryId] ?? []);
    const row = await pickForYouRow(
      [interest("a", "Paintings"), interest("b", "Prints"), interest("c", "Watches")],
      lotsFor,
      card,
    );
    expect(row?.department).toBe("Prints");
    expect(row?.lots.map((l) => l.id)).toEqual(["b0", "b1", "b2", "b3"]);
    // Stops at the first match: later interests are never read.
    expect(lotsFor).toHaveBeenCalledTimes(2);
  });

  it("caps the row at 4 lots", async () => {
    const row = await pickForYouRow([interest("a", "Cars")], async () => lots(9, "a"), card);
    expect(row?.lots).toHaveLength(4);
  });
});
