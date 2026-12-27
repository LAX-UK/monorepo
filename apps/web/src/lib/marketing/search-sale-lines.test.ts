import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { loadSearchSaleLines } from "./search-sale-lines";

const sale = (title: string): { sale: Sale } => ({
  sale: {
    title,
    startTime: new Date("2026-04-09T10:00:00Z"),
    endTime: new Date("2026-04-16T16:00:00Z"),
  } as Sale,
});

describe("loadSearchSaleLines", () => {
  it("names each sale with its dates, one read per sale", async () => {
    const read = vi.fn(async (id: string) => sale(id === "s1" ? "Spring sale" : "Prints sale"));
    const lines = await loadSearchSaleLines(
      [{ saleId: "s1" }, { saleId: "s1" }, { saleId: "s2" }],
      read,
    );
    expect(lines).toEqual({
      s1: { title: "Spring sale", date: "9–16 Apr 2026" },
      s2: { title: "Prints sale", date: "9–16 Apr 2026" },
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("also names the sale when every result is from one sale", async () => {
    const lines = await loadSearchSaleLines([{ saleId: "s1" }], async () => sale("Spring sale"));
    expect(lines?.s1?.title).toBe("Spring sale");
  });

  it("leaves a sale that cannot be read, or has no title, without a line", async () => {
    const lines = await loadSearchSaleLines(
      [{ saleId: "s1" }, { saleId: "s2" }, { saleId: "s3" }],
      async (id) => {
        if (id === "s1") throw new Error("down");
        if (id === "s2") return null;
        return sale("Spring sale");
      },
    );
    expect(Object.keys(lines ?? {})).toEqual(["s3"]);
  });

  it("is null for lots with no sale, or when no sale can be read", async () => {
    expect(await loadSearchSaleLines([{ saleId: null }], async () => sale("x"))).toBeNull();
    expect(await loadSearchSaleLines([{ saleId: "s1" }], async () => null)).toBeNull();
  });
});
