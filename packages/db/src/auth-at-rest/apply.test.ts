import { createEnvelopeCrypto } from "@auction/identity-contracts";
import type pg from "pg";
import { describe, expect, it, vi } from "vitest";
import { applyAuthAtRestBackfill } from "./apply.js";

type Counts = { account: number; oauth: number; twoFactor: number; jwks: number };

function fakePool(counts: Counts) {
  const sqls: string[] = [];
  const run = async (sql: string) => {
    sqls.push(sql);
    if (sql.includes("count(*)")) {
      const count = sql.includes('from "account"')
        ? counts.account
        : sql.includes('from "oauth_access_token"')
          ? counts.oauth
          : sql.includes('from "two_factor"')
            ? counts.twoFactor
            : counts.jwks;
      return { rows: [{ count }], rowCount: 1 };
    }
    if (sql.includes("refresh_token_hash") && counts.oauth === 0) {
      throw new Error('column "refresh_token_hash" does not exist');
    }
    return { rows: [], rowCount: 0 };
  };
  const client = { query: run, release: vi.fn() };
  const pool = { query: run, connect: async () => client } as unknown as pg.Pool;
  return { pool, sqls };
}

const crypto = createEnvelopeCrypto(Buffer.alloc(32, 1));

describe("applyAuthAtRestBackfill", () => {
  it("skips categories with nothing to seal without running their queries", async () => {
    const { pool, sqls } = fakePool({ account: 0, oauth: 0, twoFactor: 0, jwks: 0 });
    const onSkip = vi.fn();
    const stats = await applyAuthAtRestBackfill(pool, { crypto, batchSize: 10, onSkip });
    expect(stats).toEqual({ account: 0, oauthAccessToken: 0, twoFactor: 0, jwksKey: 0 });
    expect(onSkip.mock.calls.map(([category]) => category)).toEqual([
      "account",
      "oauthAccessToken",
      "twoFactor",
      "jwksKey",
    ]);
    expect(sqls.filter((sql) => !sql.includes("count(*)"))).toEqual([]);
  });

  it("still runs categories that have rows and skips only the empty one", async () => {
    const { pool, sqls } = fakePool({ account: 1, oauth: 0, twoFactor: 1, jwks: 0 });
    const onSkip = vi.fn();
    await applyAuthAtRestBackfill(pool, { crypto, batchSize: 10, onSkip });
    expect(onSkip.mock.calls.map(([category]) => category)).toEqual([
      "oauthAccessToken",
      "jwksKey",
    ]);
    expect(sqls.some((sql) => sql.includes('from "account"') && sql.includes("for update"))).toBe(
      true,
    );
    expect(
      sqls.some((sql) => sql.includes('from "two_factor"') && sql.includes("for update")),
    ).toBe(true);
    expect(sqls.some((sql) => sql.includes("refresh_token_hash"))).toBe(false);
  });
});
