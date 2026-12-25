import type { SaleListRow } from "@/lib/sale-list-row";
import { describe, expect, it } from "vitest";
import { withPinnedSales } from "./with-pinned-sales";

const row = (id: string) => ({ sale: { id } }) as SaleListRow;
const ids = (rows: SaleListRow[]) => rows.map((r) => r.sale.id);

describe("withPinnedSales", () => {
  it("adds a pinned sale outside the sales read, once", () => {
    const merged = withPinnedSales([row("a"), row("b")], [row("z")]);
    expect(ids(merged)).toEqual(["a", "b", "z"]);
  });

  it("does not double a pinned sale already in the read", () => {
    const merged = withPinnedSales([row("a"), row("b")], [row("b")]);
    expect(ids(merged)).toEqual(["a", "b"]);
  });

  it("keeps the read as it is with nothing pinned", () => {
    expect(ids(withPinnedSales([row("a")], []))).toEqual(["a"]);
  });
});
