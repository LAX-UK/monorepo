import { randomInt } from "node:crypto";
import { createDbFromPool } from "@auction/db";
import {
  artworkCodeRegistryArtist,
  artworkCodeRegistryCollection,
  artworkCodeRegistryMaker,
  shopAdminAudit,
} from "@auction/db/schema";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleCodeRegistryStore,
} from "@auction/persistence/repositories";
import { and, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FieldValidationError } from "../../errors/field-validation-error.js";
import { ShopApiError } from "../../errors/shop-api-error.js";
import {
  createDrizzleCodeRegistryReads,
  createDrizzleCodeRegistryWritesFor,
} from "../../infrastructure/drizzle-code-registry.js";
import { createDrizzleShopUnitOfWork } from "../../infrastructure/drizzle-shop-transaction-effects.js";
import { integrationSuffix, uniqueStockCode } from "../../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../../test-support/shop-integration-setup.js";
import { createCodeRegistryService } from "./code-registry.service.js";

const NOW = new Date("2026-11-24T09:00:00.000Z");
const key = () => `idem-${integrationSuffix("k")}`;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const letters = (n: number) =>
  Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join("");

/**
 * Runs as `shop_app`, the role shop-api uses, so the grants show LAX Admin may add to the
 * registries (with the audit and idempotency rows), and that it may never rename or remove one.
 */
describe.skipIf(!hasShopIntegrationDb)("code registry service (Postgres)", () => {
  let shopPool: pg.Pool;
  let ownerPool: pg.Pool;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
  });

  afterAll(async () => {
    await shopPool.end();
    await ownerPool.end();
  });

  const owner = () => createDbFromPool(ownerPool);

  function service() {
    const db = createShopDb(shopPool);
    return createCodeRegistryService({
      uow: createDrizzleShopUnitOfWork(db, "off"),
      reads: createDrizzleCodeRegistryReads(db),
      writesFor: createDrizzleCodeRegistryWritesFor(
        (session) => new DrizzleCodeRegistryStore(session),
      ),
      clock: () => NOW,
    });
  }

  /** An original from Zoho naming a new artist, as the inbound sync leaves it. */
  async function artistFromZoho(name: string) {
    const zohoArtistId = `za-${integrationSuffix("a")}`;
    const created = await new DrizzleArtworkRegisterRepository(owner()).create(
      {
        zohoProductId: `zoho-reg-${integrationSuffix("p")}`,
        stockCode: uniqueStockCode("original"),
        kind: "original",
        sourceOriginalId: null,
        title: "Tide line",
        artist: { zohoArtistId, name, code: letters(3) },
        medium: "Oil on board",
        dimensions: "40 × 50 cm",
        year: 2025,
        imageRefs: [],
        catalogueStatus: "Available",
      },
      "zoho",
      NOW,
    );
    if (!created.ok) throw new Error(`register entry: ${created.reason}`);
    return zohoArtistId;
  }

  /** A fresh artist code that no other run has taken. */
  async function freeArtistCode(): Promise<string> {
    for (;;) {
      const code = letters(3);
      const [taken] = await owner()
        .select()
        .from(artworkCodeRegistryArtist)
        .where(eq(artworkCodeRegistryArtist.code, code));
      if (!taken) return code;
    }
  }

  it("lists an artist from Zoho with no code, then adds its code with an audit row", async () => {
    const name = `Noor Ali ${integrationSuffix("n")}`;
    const zohoArtistId = await artistFromZoho(name);
    const before = await service().read();
    expect(before.uncodedArtists).toContainEqual({ zohoArtistId, name });

    const code = await freeArtistCode();
    const result = await service().addArtist({
      actorSubjectId: "admin-1",
      idempotencyKey: key(),
      zohoArtistId,
      code: code.toLowerCase(),
    });
    expect(result.registry.artists).toContainEqual({
      code,
      name,
      zohoArtistId,
      addedAt: NOW.toISOString(),
    });
    expect(result.registry.uncodedArtists.map((a) => a.zohoArtistId)).not.toContain(zohoArtistId);
    const audit = await owner()
      .select()
      .from(shopAdminAudit)
      .where(
        and(
          eq(shopAdminAudit.targetId, code),
          eq(shopAdminAudit.action, "artwork_code_registry.add_artist"),
        ),
      );
    expect(audit).toHaveLength(1);
  });

  it("adds a collection under the artist and a maker, and refuses a code taken", async () => {
    const zohoArtistId = await artistFromZoho("Mia Park");
    const artistCode = await freeArtistCode();
    await service().addArtist({
      actorSubjectId: "admin-1",
      idempotencyKey: key(),
      zohoArtistId,
      code: artistCode,
    });
    const added = await service().addCollection({
      actorSubjectId: "admin-1",
      idempotencyKey: key(),
      artistCode,
      code: "GAC",
      name: "  Garden   at Chelsea ",
    });
    expect(added.registry.collections).toContainEqual(
      expect.objectContaining({ artistCode, code: "GAC", name: "Garden at Chelsea" }),
    );
    await expect(
      service().addCollection({
        actorSubjectId: "admin-1",
        idempotencyKey: key(),
        artistCode,
        code: "GAC",
        name: "Another",
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const maker = `${letters(1)}${randomInt(100, 999)}`;
    const withMaker = await service().addMaker({
      actorSubjectId: "admin-1",
      idempotencyKey: key(),
      code: maker,
      name: "Maison Test",
    });
    expect(withMaker.registry.makers.map((m) => m.code)).toContain(maker);
  });

  it("refuses GEN, a bad shape and an artist with no work from Zoho, naming the field", async () => {
    const refused = (promise: Promise<unknown>) =>
      promise.then(
        () => null,
        (error: unknown) => error,
      );
    const gen = await refused(
      service().addMaker({ actorSubjectId: "a", idempotencyKey: key(), code: "GEN", name: "X" }),
    );
    expect(gen).toBeInstanceOf(FieldValidationError);
    const shape = await refused(
      service().addMaker({ actorSubjectId: "a", idempotencyKey: key(), code: "R", name: "X" }),
    );
    expect((shape as FieldValidationError).issues[0]?.field).toBe("code");
    const nobody = await refused(
      service().addArtist({
        actorSubjectId: "a",
        idempotencyKey: key(),
        zohoArtistId: "never-in-zoho",
        code: "QQ",
      }),
    );
    expect((nobody as FieldValidationError).issues[0]?.field).toBe("zohoArtistId");
    const unknownArtist = await refused(
      service().addCollection({
        actorSubjectId: "a",
        idempotencyKey: key(),
        artistCode: "ZZZ",
        code: "AB",
        name: "X",
      }),
    );
    expect(unknownArtist).toBeInstanceOf(ShopApiError);
  });

  it("gives shop_app no way to rename or remove an entry", async () => {
    const db = createShopDb(shopPool);
    for (const table of [
      artworkCodeRegistryArtist,
      artworkCodeRegistryCollection,
      artworkCodeRegistryMaker,
    ]) {
      // 42501: insufficient privilege.
      await expect(db.update(table).set({ name: "renamed" })).rejects.toMatchObject({
        cause: { code: "42501" },
      });
      await expect(db.delete(table)).rejects.toMatchObject({ cause: { code: "42501" } });
    }
  });
});
