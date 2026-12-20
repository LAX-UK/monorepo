import { ZohoBooksTokenSealer } from "@auction/accounting-zoho-books";
import {
  FakeClock,
  FakeZohoAccountsHost,
  RecordingLogger,
  TEST_CLIENT_SECRET,
  TEST_DEK_KEY,
  testConfig,
} from "@auction/accounting-zoho-books/testing";
import { createDb } from "@auction/db";
import { user, zohoBooksConnection } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleZohoConnectionRegistry } from "./drizzle-zoho-connection-registry.js";
import { DrizzleZohoTokenStore } from "./drizzle-zoho-token-store.js";
import { ZohoBooksConnectService } from "./zoho-books-connect.service.js";
import { BID_ORG, REDIRECT_URI, stateOf } from "./zoho-connect.test-support.js";
import { RedisZohoOAuthStateStore } from "./zoho-oauth-state-store.js";

const DATABASE_URL = process.env.DATABASE_URL;
const REDIS_URL = process.env.REDIS_URL;

/**
 * The connect flow with the real pieces: Redis for the state, Postgres for the connection, the
 * sealing helper, and a fake Zoho accounts host in place of Zoho.
 */
describe.skipIf(!DATABASE_URL || !REDIS_URL)("Books connect flow (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by the skipIf above
  const db = createDb(DATABASE_URL!);
  // biome-ignore lint/style/noNonNullAssertion: gated by the skipIf above
  const redis = new Redis(REDIS_URL!, { maxRetriesPerRequest: 1 });
  const states = new RedisZohoOAuthStateStore(redis);
  const staffId = `books-flow-${Date.now().toString(36)}`;

  beforeAll(async () => {
    const now = new Date();
    await db.insert(user).values({
      id: staffId,
      name: "Books Flow",
      email: `${staffId}@example.test`,
      createdAt: now,
      updatedAt: now,
    });
    await db.delete(zohoBooksConnection).where(eq(zohoBooksConnection.organizationId, BID_ORG));
  });
  afterAll(async () => {
    await db.delete(zohoBooksConnection).where(eq(zohoBooksConnection.organizationId, BID_ORG));
    await db.delete(user).where(eq(user.id, staffId));
    redis.disconnect();
  });

  function build() {
    const config = testConfig();
    const zoho = new FakeZohoAccountsHost({
      clientId: config.clientId,
      clientSecret: TEST_CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
      organisations: [{ organization_id: BID_ORG, name: "Test Bid Organisation" }],
    });
    const logger = new RecordingLogger();
    const service = new ZohoBooksConnectService({
      config,
      redirectUri: REDIRECT_URI,
      appEnv: "test",
      sealer: ZohoBooksTokenSealer.fromKey(TEST_DEK_KEY),
      transport: zoho,
      clock: new FakeClock(),
      states,
      registry: new DrizzleZohoConnectionRegistry(db),
      logger,
    });
    return { service, zoho, logger };
  }

  it("connects, stores the refresh token sealed, and the worker's store can read it back", async () => {
    const { service, zoho, logger } = build();
    const built = await service.buildConsentUrl({
      userId: staffId,
      organizationId: BID_ORG,
      entity: "london_auction_xchange",
    });
    if (!built.ok) throw new Error(built.code);
    const state = stateOf(built.url);
    const code = zoho.grantCode();

    const result = await service.complete({ userId: staffId, state, code });
    expect(result).toMatchObject({ ok: true, organizationId: BID_ORG });

    const [row] = await db
      .select()
      .from(zohoBooksConnection)
      .where(eq(zohoBooksConnection.organizationId, BID_ORG));
    expect(row?.connectedByUserId).toBe(staffId);
    expect(row?.legalEntity).toBe("london_auction_xchange");
    expect(row?.refreshTokenSealed.startsWith("v1:")).toBe(true);
    expect(row?.accessTokenSealed).toBe(null);
    const [refreshToken] = zoho.issuedRefreshTokens;
    expect(
      ZohoBooksTokenSealer.fromKey(TEST_DEK_KEY).open(
        (await new DrizzleZohoTokenStore(db).load(BID_ORG))?.refreshTokenSealed ?? "",
      ),
    ).toBe(refreshToken);

    // Nothing in the table or the logs carries a token, the code, the state or a key.
    const everything = JSON.stringify([row, logger.entries]);
    for (const secret of [
      ...zoho.issuedAccessTokens,
      ...zoho.issuedRefreshTokens,
      code,
      state,
      TEST_CLIENT_SECRET,
      TEST_DEK_KEY,
    ]) {
      expect(everything).not.toContain(secret);
    }

    // The state is spent.
    expect(await service.complete({ userId: staffId, state, code: zoho.grantCode() })).toEqual({
      ok: false,
      code: "invalid_state",
    });
  });

  describe("RedisZohoOAuthStateStore", () => {
    const intent = {
      userId: "staff-1",
      organizationId: BID_ORG,
      entity: "london_auction_xchange" as const,
    };

    it("hands a state to exactly one of several callers at once", async () => {
      await states.put("race", intent, 600);
      const taken = await Promise.all(Array.from({ length: 8 }, () => states.take("race")));
      expect(taken.filter((value) => value !== null)).toEqual([intent]);
    });

    it("expires a state and keeps no longer than ten minutes", async () => {
      await states.put("short", intent, 1);
      await states.put("long", intent, 600);
      const ttl = await redis.ttl("zoho_books:oauth_state:long");
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(600);
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      expect(await states.take("short")).toBe(null);
      expect(await states.take("long")).toEqual(intent);
    });

    it("treats an unreadable or incomplete value as no state", async () => {
      await redis.set("zoho_books:oauth_state:junk", "not json", "EX", 60);
      await redis.set("zoho_books:oauth_state:partial", JSON.stringify({ userId: "x" }), "EX", 60);
      expect(await states.take("junk")).toBe(null);
      expect(await states.take("partial")).toBe(null);
      expect(await states.take("missing")).toBe(null);
    });
  });
});
