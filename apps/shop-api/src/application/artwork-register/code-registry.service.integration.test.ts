import { randomInt } from "node:crypto";
import { createDbFromPool } from "@auction/db";
import {
  artworkCodeRegistryArtist,
  artworkCodeRegistryCollection,
  artworkCodeRegistryMaker,
  artworkRegister,
  shopAdminAudit,
} from "@auction/db/schema";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleCodeRegistryStore,
} from "@auction/persistence/repositories";
import { and, eq, like } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FieldValidationError } from "../../errors/field-validation-error.js";
import { ShopApiError } from "../../errors/shop-api-error.js";
import {
  createDrizzleCodeRegistryReads,
  createDrizzleCodeRegistryWritesFor,
} from "../../infrastructure/drizzle-code-registry.js";
import { createDrizzleShopUnitOfWork } from "../../infrastructure/drizzle-shop-transaction-effects.js";
import { integrationSuffix } from "../../test-support/shop-fixtures.js";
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
 * Runs as `shop_app`, the role shop-api uses, so the grants show lax admin may add to the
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

  /** A legacy stock code: its artist part is not 2 to 3 letters, so it sets no artist code. */
  const legacyStockCode = () =>
    `LAX-ORI-${letters(6)}-${letters(4)}-26-${String(randomInt(1, 9999)).padStart(4, "0")}`;

  /**
   * An original from Zoho naming an artist, as the inbound sync leaves it. By default its stock code
   * is a legacy one, so the artist has no code yet; pass a stock code to give the artist one.
   */
  async function artistFromZoho(
    name: string,
    options: { zohoArtistId?: string; stockCode?: string } = {},
  ) {
    const zohoArtistId = options.zohoArtistId ?? `za-${integrationSuffix("a")}`;
    const created = await new DrizzleArtworkRegisterRepository(owner()).create(
      {
        zohoProductId: `zoho-reg-${integrationSuffix("p")}`,
        stockCode: options.stockCode ?? legacyStockCode(),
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

  /** A fresh artist code that no other run has taken or printed on a stock code. */
  async function freeArtistCode(): Promise<string> {
    for (;;) {
      const code = letters(3);
      const [taken] = await owner()
        .select()
        .from(artworkCodeRegistryArtist)
        .where(eq(artworkCodeRegistryArtist.code, code));
      const [issued] = await owner()
        .select()
        .from(artworkRegister)
        .where(like(artworkRegister.stockCode, `LAX-%-${code}-%`));
      if (!taken && !issued) return code;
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

  it("never gives a code already on issued stock codes, and never codes an artist twice", async () => {
    // Artist X's stock codes carry a code the registry has not stored; artist Y has none.
    const xCode = await freeArtistCode();
    const xId = await artistFromZoho("Artist X", {
      stockCode: `LAX-ORI-${xCode}-GAC-26-0001`,
    });
    const yId = await artistFromZoho("Artist Y");
    const read = await service().read();
    const offered = read.uncodedArtists.map((a) => a.zohoArtistId);
    expect(offered).toContain(yId);
    expect(offered).not.toContain(xId);

    const refused = (promise: Promise<unknown>) =>
      promise.then(
        () => null,
        (error: unknown) => error,
      );
    // Y may not take X's printed code.
    await expect(
      refused(
        service().addArtist({
          actorSubjectId: "admin-1",
          idempotencyKey: key(),
          zohoArtistId: yId,
          code: xCode,
        }),
      ),
    ).resolves.toMatchObject({ statusCode: 409 });
    // X already has a code by its stock codes, so it is not given a second one.
    await expect(
      refused(
        service().addArtist({
          actorSubjectId: "admin-1",
          idempotencyKey: key(),
          zohoArtistId: xId,
          code: await freeArtistCode(),
        }),
      ),
    ).resolves.toMatchObject({ statusCode: 409 });
    // A code on a stock code with no Zoho artist is issued too.
    const orphan = await freeArtistCode();
    await new DrizzleArtworkRegisterRepository(owner()).create(
      {
        zohoProductId: `zoho-reg-${integrationSuffix("p")}`,
        stockCode: `LAX-ORI-${orphan}-AB-26-0001`,
        kind: "original",
        sourceOriginalId: null,
        title: "Untitled",
        artist: { zohoArtistId: null, name: "Unknown", code: orphan },
        medium: "Oil",
        dimensions: "10 × 10 cm",
        year: 2025,
        imageRefs: [],
        catalogueStatus: "Available",
      },
      "zoho",
      NOW,
    );
    await expect(
      refused(
        service().addArtist({
          actorSubjectId: "admin-1",
          idempotencyKey: key(),
          zohoArtistId: yId,
          code: orphan,
        }),
      ),
    ).resolves.toMatchObject({ statusCode: 409 });
    // X's printed collection is taken; a new one waits until X is stored (the backfill).
    await expect(
      refused(
        service().addCollection({
          actorSubjectId: "admin-1",
          idempotencyKey: key(),
          artistCode: xCode,
          code: "GAC",
          name: "Garden",
        }),
      ),
    ).resolves.toMatchObject({ statusCode: 409 });
    const notStored = await refused(
      service().addCollection({
        actorSubjectId: "admin-1",
        idempotencyKey: key(),
        artistCode: xCode,
        code: "NEW",
        name: "New",
      }),
    );
    expect((notStored as FieldValidationError).issues[0]?.field).toBe("artistCode");
    const stored = await owner()
      .select()
      .from(artworkCodeRegistryArtist)
      .where(eq(artworkCodeRegistryArtist.zohoArtistId, yId));
    expect(stored).toHaveLength(0);
  });

  it("shows and stores the same name when Zoho has two spellings of an artist", async () => {
    const zohoArtistId = await artistFromZoho("Noor Al-Rashid");
    await artistFromZoho("Noor Al-Rashid", { zohoArtistId });
    await artistFromZoho("Noor Al Rashid", { zohoArtistId });
    const read = await service().read();
    expect(read.uncodedArtists).toContainEqual({ zohoArtistId, name: "Noor Al-Rashid" });
    const code = await freeArtistCode();
    const added = await service().addArtist({
      actorSubjectId: "admin-1",
      idempotencyKey: key(),
      zohoArtistId,
      code,
    });
    expect(added.registry.artists).toContainEqual(
      expect.objectContaining({ code, name: "Noor Al-Rashid" }),
    );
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
