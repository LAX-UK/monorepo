import { ZohoBooksTokenSealer } from "@auction/accounting-zoho-books";
import { TEST_DEK_KEY, runZohoTokenStoreContract } from "@auction/accounting-zoho-books/testing";
import { createDb } from "@auction/db";
import { user, zohoBooksConnection } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DrizzleZohoConnectionRegistry } from "./drizzle-zoho-connection-registry.js";
import { DrizzleZohoTokenStore } from "./drizzle-zoho-token-store.js";
import { dbAsRole } from "./role-scoped-db.test-support.js";

/**
 * The token store runs as `worker_app` and the registry as `api_app`, so the column grants are
 * exercised in every run: on the role's own URL when `DATABASE_URL_WORKER` / `DATABASE_URL_API` is
 * set, and otherwise by switching the owner connection to the role. The owner connection reads the
 * table back, to look at what is really stored. Needs the role grants applied (`db:roles`).
 */
const OWNER_URL = process.env.DATABASE_URL;
const ORG = "20091234567";
const OTHER_ORG = "20091234568";
const sealer = ZohoBooksTokenSealer.fromKey(TEST_DEK_KEY);

describe.skipIf(!OWNER_URL)("Zoho Books connection table (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by the skipIf above
  const owner = createDb(OWNER_URL!);
  const ownerUrl = OWNER_URL as string;
  const store = new DrizzleZohoTokenStore(
    dbAsRole(ownerUrl, "worker_app", process.env.DATABASE_URL_WORKER),
  );
  const apiDb = dbAsRole(ownerUrl, "api_app", process.env.DATABASE_URL_API);
  const registry = new DrizzleZohoConnectionRegistry(apiDb);

  const rowOf = async (organizationId = ORG) =>
    (
      await owner
        .select()
        .from(zohoBooksConnection)
        .where(eq(zohoBooksConnection.organizationId, organizationId))
    )[0];
  const clean = async () => {
    for (const id of [ORG, OTHER_ORG]) {
      await owner.delete(zohoBooksConnection).where(eq(zohoBooksConnection.organizationId, id));
    }
  };
  const staffId = `books-it-${Date.now().toString(36)}`;
  const anyUserId = async () => staffId;
  beforeAll(async () => {
    const now = new Date();
    await owner.insert(user).values({
      id: staffId,
      name: "Books Test",
      email: `${staffId}@example.test`,
      createdAt: now,
      updatedAt: now,
    });
  });
  beforeEach(clean);
  afterAll(async () => {
    await clean();
    await owner.delete(user).where(eq(user.id, staffId));
  });

  describe("DrizzleZohoTokenStore", () => {
    runZohoTokenStoreContract({ describe, it, expect }, () => store);

    it("lets only one of two workers apply a refresh made against the same version", async () => {
      await store.saveConnection(ORG, sealer.seal("refresh-1"));
      const version = (await store.load(ORG))?.version ?? "";
      const results = await Promise.all(
        ["a", "b", "c", "d"].map((name) =>
          store.saveRefreshed(ORG, version, {
            accessTokenSealed: sealer.seal(`access-${name}`),
            accessTokenExpiresAtMs: Date.now() + 3_600_000,
          }),
        ),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it("keeps a rotated refresh token only when the refresh was applied", async () => {
      await store.saveConnection(ORG, sealer.seal("refresh-1"));
      const version = (await store.load(ORG))?.version ?? "";
      const rotated = sealer.seal("refresh-2");
      expect(
        await store.saveRefreshed(ORG, version, {
          accessTokenSealed: sealer.seal("access"),
          accessTokenExpiresAtMs: 5_000,
          refreshTokenSealed: rotated,
        }),
      ).toBe(true);
      expect((await store.load(ORG))?.refreshTokenSealed).toBe(rotated);
      expect(
        await store.saveRefreshed(ORG, version, {
          accessTokenSealed: sealer.seal("late"),
          accessTokenExpiresAtMs: 6_000,
          refreshTokenSealed: sealer.seal("refresh-3"),
        }),
      ).toBe(false);
      expect((await store.load(ORG))?.refreshTokenSealed).toBe(rotated);
    });

    it("records the last refresh and clears the failure code on a good one", async () => {
      await store.saveConnection(ORG, sealer.seal("refresh"));
      const first = (await store.load(ORG))?.version ?? "";
      await store.markNeedsReauth(ORG, first, "zoho_books_invalid_grant");
      expect((await rowOf())?.lastRefreshErrorCode).toBe("zoho_books_invalid_grant");
      await store.saveConnection(ORG, sealer.seal("refresh-new"));
      const version = (await store.load(ORG))?.version ?? "";
      await store.saveRefreshed(ORG, version, {
        accessTokenSealed: sealer.seal("access"),
        accessTokenExpiresAtMs: Date.now() + 1_000,
      });
      const row = await rowOf();
      expect(row?.lastRefreshedAt).toBeInstanceOf(Date);
      expect(row?.lastRefreshErrorCode).toBe(null);
    });

    it("keeps organisations apart", async () => {
      await store.saveConnection(ORG, sealer.seal("refresh-a"));
      await store.saveConnection(OTHER_ORG, sealer.seal("refresh-b"));
      const before = await store.load(OTHER_ORG);
      const version = (await store.load(ORG))?.version ?? "";
      await store.saveRefreshed(ORG, version, {
        accessTokenSealed: sealer.seal("access-a"),
        accessTokenExpiresAtMs: 1,
      });
      expect(await store.load(OTHER_ORG)).toEqual(before);
      expect(sealer.open((await store.load(ORG))?.refreshTokenSealed ?? "")).toBe("refresh-a");
    });

    it("never accepts a token that is not sealed, and stores sealed values as given", async () => {
      await expect(store.saveConnection(ORG, "plaintext-refresh-token")).rejects.toThrow();
      expect(await rowOf()).toBeUndefined();

      const refresh = "1000.plain.refresh.token";
      const access = "1000.plain.access.token";
      await store.saveConnection(ORG, sealer.seal(refresh));
      const version = (await store.load(ORG))?.version ?? "";
      await store.saveRefreshed(ORG, version, {
        accessTokenSealed: sealer.seal(access),
        accessTokenExpiresAtMs: Date.now() + 1_000,
      });
      const row = await rowOf();
      expect(row?.refreshTokenSealed.startsWith("v1:")).toBe(true);
      expect(row?.accessTokenSealed?.startsWith("v1:")).toBe(true);
      expect(JSON.stringify(row)).not.toContain(refresh);
      expect(JSON.stringify(row)).not.toContain(access);
      await expect(
        store.saveRefreshed(ORG, String((await store.load(ORG))?.version), {
          accessTokenSealed: "plaintext-access-token",
          accessTokenExpiresAtMs: 1,
        }),
      ).rejects.toThrow();
    });

    it("refuses a version that is not one it gave out", async () => {
      await store.saveConnection(ORG, sealer.seal("refresh"));
      for (const bad of ["", "abc", "-1", "0", "1.5"]) {
        expect(
          await store.saveRefreshed(ORG, bad, {
            accessTokenSealed: sealer.seal("x"),
            accessTokenExpiresAtMs: 1,
          }),
        ).toBe(false);
        expect(await store.markNeedsReauth(ORG, bad, "code")).toBe(false);
      }
    });
  });

  describe("DrizzleZohoConnectionRegistry", () => {
    const record = {
      organizationId: ORG,
      organizationName: "Test Organisation",
      legalEntity: "london_auction_xchange" as const,
      connectedByUserId: null as unknown as string,
      refreshTokenSealed: sealer.seal("refresh"),
    };

    it("records who connected what, and lists it without any token", async () => {
      await registry.connect({ ...record, connectedByUserId: await anyUserId() });
      const [summary] = await registry.list();
      expect(summary).toMatchObject({
        organizationId: ORG,
        organizationName: "Test Organisation",
        legalEntity: "london_auction_xchange",
        status: "healthy",
        lastRefreshErrorCode: null,
      });
      expect(summary?.connectedAt).toBeInstanceOf(Date);
      expect(JSON.stringify(summary)).not.toContain("v1:");
    });

    it("lets the worker's token store use a connection the API made", async () => {
      await registry.connect({ ...record, connectedByUserId: await anyUserId() });
      const loaded = await store.load(ORG);
      expect(sealer.open(loaded?.refreshTokenSealed ?? "")).toBe("refresh");
      expect(loaded?.status).toBe("healthy");
    });

    it("a reconnect replaces the tokens, clears needs_reauth and defeats an older refresh", async () => {
      const userId = await anyUserId();
      await registry.connect({ ...record, connectedByUserId: userId });
      const stale = (await store.load(ORG))?.version ?? "";
      await store.markNeedsReauth(ORG, stale, "zoho_books_invalid_grant");
      await registry.connect({
        ...record,
        connectedByUserId: userId,
        refreshTokenSealed: sealer.seal("refresh-2"),
      });
      const after = await store.load(ORG);
      expect(after?.status).toBe("healthy");
      expect(after?.accessTokenSealed).toBe(null);
      expect(sealer.open(after?.refreshTokenSealed ?? "")).toBe("refresh-2");
      expect(
        await store.saveRefreshed(ORG, stale, {
          accessTokenSealed: sealer.seal("from-before"),
          accessTokenExpiresAtMs: 1,
        }),
      ).toBe(false);
      expect((await registry.list())[0]?.status).toBe("healthy");
    });

    it("shows a refresh that is failing", async () => {
      await registry.connect({ ...record, connectedByUserId: await anyUserId() });
      const version = (await store.load(ORG))?.version ?? "";
      await store.markNeedsReauth(ORG, version, "zoho_books_invalid_grant");
      expect((await registry.list())[0]).toMatchObject({
        status: "needs_reauth",
        lastRefreshErrorCode: "zoho_books_invalid_grant",
      });
    });

    it("disconnects one organisation and reports whether there was one", async () => {
      const userId = await anyUserId();
      await registry.connect({ ...record, connectedByUserId: userId });
      await registry.connect({
        ...record,
        organizationId: OTHER_ORG,
        legalEntity: "london_art_exchange",
        connectedByUserId: userId,
      });
      expect(await registry.disconnect(ORG)).toBe(true);
      expect(await registry.disconnect(ORG)).toBe(false);
      expect((await registry.list()).map((c) => c.organizationId)).toEqual([OTHER_ORG]);
      expect(await store.load(ORG)).toBe(null);
    });

    it("keeps one organisation per legal entity: connecting another replaces the first", async () => {
      const userId = await anyUserId();
      expect(await registry.connect({ ...record, connectedByUserId: userId })).toEqual({
        replacedOrganizationIds: [],
      });
      expect(
        await registry.connect({ ...record, organizationId: OTHER_ORG, connectedByUserId: userId }),
      ).toEqual({ replacedOrganizationIds: [ORG] });
      expect((await registry.list()).map((c) => c.organizationId)).toEqual([OTHER_ORG]);
      expect(await store.load(ORG)).toBe(null);
      // Reconnecting the same organisation replaces nothing.
      expect(
        await registry.connect({ ...record, organizationId: OTHER_ORG, connectedByUserId: userId }),
      ).toEqual({ replacedOrganizationIds: [] });
    });

    it("refuses two organisations for one entity at the database, but allows several with none", async () => {
      await owner.insert(zohoBooksConnection).values({
        organizationId: ORG,
        refreshTokenSealed: sealer.seal("a"),
        legalEntity: "london_art_exchange",
      });
      await expect(
        owner.insert(zohoBooksConnection).values({
          organizationId: OTHER_ORG,
          refreshTokenSealed: sealer.seal("b"),
          legalEntity: "london_art_exchange",
        }),
      ).rejects.toThrow();
      await store.saveConnection(OTHER_ORG, sealer.seal("c"));
      const [orphan] = (await registry.list()).filter((c) => c.organizationId === OTHER_ORG);
      expect(orphan?.legalEntity).toBe(null);
    });

    it("forgets the last refresh on a reconnect", async () => {
      const userId = await anyUserId();
      await registry.connect({ ...record, connectedByUserId: userId });
      const version = (await store.load(ORG))?.version ?? "";
      await store.saveRefreshed(ORG, version, {
        accessTokenSealed: sealer.seal("access"),
        accessTokenExpiresAtMs: Date.now() + 1_000,
      });
      expect((await rowOf())?.lastRefreshedAt).toBeInstanceOf(Date);
      await registry.connect({ ...record, connectedByUserId: userId });
      expect((await rowOf())?.lastRefreshedAt).toBe(null);
    });

    it("runs as the API role: it may not read a sealed column back", async () => {
      await registry.connect({ ...record, connectedByUserId: await anyUserId() });
      await expect(
        apiDb.select({ sealed: zohoBooksConnection.refreshTokenSealed }).from(zohoBooksConnection),
      ).rejects.toThrow();
    });

    it("refuses a refresh token that is not sealed", async () => {
      await expect(
        registry.connect({
          ...record,
          connectedByUserId: await anyUserId(),
          refreshTokenSealed: "plaintext",
        }),
      ).rejects.toThrow();
    });
  });
});
