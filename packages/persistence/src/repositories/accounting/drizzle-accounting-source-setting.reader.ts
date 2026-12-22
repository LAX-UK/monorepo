import {
  type BooksSwitchConfig,
  PRODUCTS,
  type Result,
  type SwitchCode,
  parseBooksSwitchConfig,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import { accountingSourceSetting } from "@auction/db/schema";
import type { IAccountingSourceSettingReader } from "../../interfaces/accounting.js";

/**
 * Reads `books_mode` alone, for every Books decision. `xero_mode` is never selected, so a bad
 * Xero value cannot stop Books and the Xero columns can later be dropped without touching a reader.
 */
export class DrizzleAccountingSourceSettingReader implements IAccountingSourceSettingReader {
  constructor(private readonly db: Database) {}

  async read(): Promise<Result<BooksSwitchConfig, SwitchCode>> {
    const rows = await this.db
      .select({
        product: accountingSourceSetting.product,
        books: accountingSourceSetting.booksMode,
      })
      .from(accountingSourceSetting);
    const config: Record<string, unknown> = {};
    for (const product of PRODUCTS) {
      const row = rows.find((r) => r.product === product);
      if (row) config[product] = { books: row.books };
    }
    // A missing product is the domain's `missing_product` refusal, never a silent default.
    return parseBooksSwitchConfig(config);
  }
}
