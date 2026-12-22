import type { Database } from "@auction/db";
import { accountingSourceSetting } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleAccountingSourceSettingReader } from "./drizzle-accounting-source-setting.reader.js";

/** A database that answers one select and remembers which columns it was asked for. */
function fakeDb(rows: Record<string, unknown>[]) {
  const asked: { fields?: Record<string, unknown> } = {};
  const db = {
    select(fields?: Record<string, unknown>) {
      asked.fields = fields;
      return { from: async () => rows };
    },
  } as unknown as Database;
  return { db, asked };
}

describe("DrizzleAccountingSourceSettingReader", () => {
  it("selects books_mode alone, never xero_mode", async () => {
    const { db, asked } = fakeDb([
      { product: "bid", books: "off" },
      { product: "shop", books: "test_org" },
      { product: "lax_art", books: "live" },
    ]);
    const read = await new DrizzleAccountingSourceSettingReader(db).read();
    expect(asked.fields).toEqual({
      product: accountingSourceSetting.product,
      books: accountingSourceSetting.booksMode,
    });
    expect(read).toEqual({
      ok: true,
      value: { bid: { books: "off" }, shop: { books: "test_org" }, lax_art: { books: "live" } },
    });
  });

  it("is not stopped by anything in a Xero column", async () => {
    const { db } = fakeDb(
      ["bid", "shop", "lax_art"].map((product) => ({
        product,
        books: "dry_run",
        xeroMode: "garbage",
      })),
    );
    const read = await new DrizzleAccountingSourceSettingReader(db).read();
    expect(read.ok).toBe(true);
  });

  it("refuses an unknown Books mode and a missing product", async () => {
    const bad = fakeDb([
      { product: "bid", books: "off" },
      { product: "shop", books: "maybe" },
      { product: "lax_art", books: "off" },
    ]);
    const refusedMode = await new DrizzleAccountingSourceSettingReader(bad.db).read();
    expect(refusedMode).toMatchObject({ ok: false, refusal: { code: "bad_mode" } });
    const missing = fakeDb([{ product: "bid", books: "off" }]);
    const refusedProduct = await new DrizzleAccountingSourceSettingReader(missing.db).read();
    expect(refusedProduct).toMatchObject({ ok: false, refusal: { code: "missing_product" } });
  });
});
