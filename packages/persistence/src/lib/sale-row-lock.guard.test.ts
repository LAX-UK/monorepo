import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repositories = join(dirname(fileURLToPath(import.meta.url)), "..", "repositories");
const source = (file: string) => readFileSync(join(repositories, file), "utf8");

describe("sale lock order (sale row before lot rows)", () => {
  it("sale delete takes the sale lock before it writes any lot", () => {
    const code = source("drizzle-sale-soft-delete.side-effects.ts");
    const lock = code.indexOf("lockSaleRow(");
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(code.indexOf(".update(lot)"));
  });

  it("lot delete takes the sale lock before it locks the lot", () => {
    const code = source("drizzle-lot-soft-delete.side-effects.ts");
    const lock = code.indexOf("lockSaleRow(");
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(code.indexOf('.for("update")'));
  });

  it("the sale repository's lock is the shared helper", () => {
    expect(source("drizzle-sale.repository.ts")).toContain("lockSaleRow(");
  });

  it("the premium reset locks lots in id order", () => {
    expect(source("drizzle-lot.repository.ts")).toContain("ORDER BY ${lot.id} FOR UPDATE");
  });
});
