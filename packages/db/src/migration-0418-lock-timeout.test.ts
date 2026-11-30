import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("migration 0418 bid.max_auto_bid_set_at", () => {
  it("waits at most 5s for the table lock, so live bidding is not queued for long", () => {
    const sql = readFileSync(
      join(__dirname, "../drizzle/0418_bid_max_auto_bid_set_at.sql"),
      "utf8",
    );
    expect(sql).toMatch(/SET LOCAL lock_timeout = '5s'/);
  });
});
