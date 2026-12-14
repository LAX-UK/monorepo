import type { PrintCatalogueApplyRequest } from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import { shopAdminAudit, shopArtwork, shopEdition, shopMediaAsset } from "@auction/db/schema";
import { and, asc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEditionRunServices } from "../../application/edition-runs/edition-run-services.js";
import { createZohoPrintCatalogueService } from "../../application/edition-runs/zoho-print-catalogue.service.js";
import { integrationSuffix, requireDefined } from "../../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../../test-support/shop-integration-setup.js";
import { createDrizzleArtistCatalogueWriter } from "../drizzle-artist-catalogue.writer.js";
import { createDrizzleArtworkCatalogueWriter } from "../drizzle-artwork-catalogue.writer.js";
import { createDrizzleShopUnitOfWork } from "../drizzle-shop-transaction-effects.js";
import { createDrizzleEditionRunUnitOfWork } from "./drizzle-edition-run.unit-of-work.js";
import { createDrizzleZohoPrintCatalogueUnitOfWork } from "./drizzle-zoho-print-listing.store.js";

const ACTOR = "zoho-print-catalogue-it-staff";
const key = () => `idem-${integrationSuffix("zpc")}`;

/**
 * Zoho's print catalogue applied to lax shop (PR 3b) against real Postgres as `shop_app`: a draft
 * made for a new main run and a companion, idempotent applies, a change while nothing is offered,
 * lax shop's refusal once prints are offered (nothing written), the dry run that rolls back, and
 * the reason kept in the listing's history.
 */
describe.skipIf(!hasShopIntegrationDb)("Zoho print catalogue apply", { timeout: 60_000 }, () => {
  let shopPool: pg.Pool;
  let ownerPool: pg.Pool;
  let db: Database;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    db = createShopDb(shopPool);
  });

  afterAll(async () => {
    await shopPool.end();
    await ownerPool.end();
  });

  function setup() {
    const uow = createDrizzleShopUnitOfWork(db, "off");
    const editionRunUow = createDrizzleEditionRunUnitOfWork(uow);
    const services = createEditionRunServices({
      uow: editionRunUow,
      clock: { now: () => new Date() },
    });
    return {
      catalogue: createZohoPrintCatalogueService({
        uow: createDrizzleZohoPrintCatalogueUnitOfWork(uow, editionRunUow),
        runs: services.runs,
        printsFromOriginal: services.printsFromOriginal,
      }),
      writer: createDrizzleArtworkCatalogueWriter(uow, {
        resolveMediaUrl: (v) => (v ? `/${v}` : null),
        editionRuns: services.recorder,
        originalPrints: services.originalPrintsRecorder,
        releaseAlerts: { recordPublished: async () => ({ queued: 0 }) },
      }),
      artists: createDrizzleArtistCatalogueWriter(uow),
    };
  }

  /** A lax art original linked to a Zoho Product, as the inbound artwork sync leaves it. */
  async function original() {
    const { writer, artists } = setup();
    const { artistId } = await artists.createArtist({
      displayName: `Artist ${integrationSuffix("a")}`,
      slug: `it-zpc-artist-${integrationSuffix("a")}`,
      discipline: null,
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    const mediaKey = `artwork/${integrationSuffix("img")}.jpg`;
    await db.insert(shopMediaAsset).values({
      key: mediaKey,
      kind: "artwork_image",
      status: "active",
      contentType: "image/jpeg",
      byteSize: 1024,
    });
    const created = await writer.createArtwork({
      slug: `it-zpc-original-${integrationSuffix("o")}`,
      title: "Harbour at dusk",
      artistId,
      yearCreated: 2024,
      medium: "Oil on linen",
      dimensions: "60 × 80 cm",
      description: null,
      run: null,
      prints: null,
      printPricePence: null,
      saleState: "price_on_application",
      salesChannel: "art",
      images: [{ mediaKey, alt: "The harbour" }],
      seoTitle: null,
      seoDescription: null,
      canSetPrice: true,
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    const zohoId = `46${Date.now()}${Math.floor(Math.random() * 1000)}`;
    await db
      .update(shopArtwork)
      .set({ zohoProductId: zohoId })
      .where(eq(shopArtwork.id, created.artworkId));
    return { artworkId: created.artworkId, zohoId };
  }

  function request(
    originalZohoId: string,
    overrides: Partial<PrintCatalogueApplyRequest> = {},
    fields: Partial<PrintCatalogueApplyRequest["fields"]> = {},
  ): PrintCatalogueApplyRequest {
    return {
      zohoRecordId: "7000001",
      role: "main",
      listingArtworkId: null,
      originalZohoId,
      mainListingArtworkId: null,
      reason: "zoho_master",
      createIfMissing: true,
      fields: {
        title: "Harbour at dusk, prints",
        edition: { type: "numbered", size: 30, allocation: { buyer: 12, artist: 12, lax: 6 } },
        printSize: "A2",
        printPaper: "COT",
        framesOffered: ["UNF", "FRB"],
        printPricePence: 45_000,
        proofsKept: { ap: 2, pp: 0, hc: 0, bat: 0 },
        ...fields,
      },
      ...overrides,
    };
  }

  async function listing(id: string) {
    const [row] = await db.select().from(shopArtwork).where(eq(shopArtwork.id, id));
    return requireDefined(row, "listing");
  }

  async function prints(id: string) {
    return db
      .select({ stockRef: shopEdition.stockRef, allocation: shopEdition.allocation })
      .from(shopEdition)
      .where(eq(shopEdition.artworkId, id))
      .orderBy(asc(shopEdition.stockRef));
  }

  it("makes a draft for a new main run with Zoho's plan, and a second apply writes nothing", async () => {
    const { catalogue } = setup();
    const { artworkId: originalId, zohoId } = await original();
    const created = await catalogue.apply(request(zohoId));
    expect(created.outcome).toBe("created");
    const id = requireDefined(created.listingArtworkId, "listing id");
    expect(await listing(id)).toMatchObject({
      title: "Harbour at dusk, prints",
      sourceOriginalArtworkId: originalId,
      runKind: "limited",
      runSize: 30,
      allocBuyer: 12,
      allocArtist: 12,
      allocLax: 6,
      printSize: "A2",
      printPaper: "COT",
      printPricePence: 45_000,
      framesOffered: ["UNF", "FRB"],
      proofsKeptAp: 2,
      publishedAt: null,
    });
    expect(await prints(id)).toHaveLength(30);

    const again = await catalogue.apply(request(zohoId, { listingArtworkId: id }));
    expect(again).toEqual({
      outcome: "unchanged",
      listingArtworkId: id,
      changed: [],
      refusal: null,
    });
  });

  it("applies Zoho's edits while nothing is offered and keeps the reason in the history", async () => {
    const { catalogue } = setup();
    const { zohoId } = await original();
    const id = requireDefined((await catalogue.apply(request(zohoId))).listingArtworkId, "id");
    const applied = await catalogue.apply(
      request(
        zohoId,
        { listingArtworkId: id },
        {
          title: "Harbour, prints",
          printPricePence: 50_000,
          framesOffered: ["UNF"],
          edition: { type: "numbered", size: 20, allocation: { buyer: 8, artist: 8, lax: 4 } },
        },
      ),
    );
    expect(applied.outcome).toBe("applied");
    expect(applied.changed.sort()).toEqual(["allowedFrames", "printPricePence", "run", "title"]);
    expect(await listing(id)).toMatchObject({
      title: "Harbour, prints",
      printPricePence: 50_000,
      framesOffered: ["UNF"],
      runSize: 20,
    });
    expect(await prints(id)).toHaveLength(20);
    const [audit] = await db
      .select()
      .from(shopAdminAudit)
      .where(
        and(
          eq(shopAdminAudit.targetId, id),
          eq(shopAdminAudit.action, "apply_zoho_print_catalogue"),
        ),
      );
    expect(JSON.parse(audit?.afterJson ?? "{}")).toMatchObject({
      reason: "zoho_master",
      zohoRecordId: "7000001",
    });
  });

  it("refuses a plan change once prints are offered, writing nothing (a hold in Zoho)", async () => {
    const { catalogue } = setup();
    const { zohoId } = await original();
    const id = requireDefined((await catalogue.apply(request(zohoId))).listingArtworkId, "id");
    const [first] = await prints(id);
    await db
      .update(shopEdition)
      .set({ listingStatus: "authorised", saleAuthorisedAt: new Date() })
      .where(and(eq(shopEdition.artworkId, id), eq(shopEdition.stockRef, first?.stockRef ?? 1)));
    const refused = await catalogue.apply(
      request(
        zohoId,
        { listingArtworkId: id },
        {
          title: "A new title too",
          edition: { type: "numbered", size: 40, allocation: { buyer: 16, artist: 16, lax: 8 } },
        },
      ),
    );
    expect(refused.outcome).toBe("refused");
    expect(refused.refusal?.code).toBe("run_fixed_after_offer");
    // The whole change rolled back: not even the title moved.
    expect(await listing(id)).toMatchObject({ title: "Harbour at dusk, prints", runSize: 30 });
    expect(await prints(id)).toHaveLength(30);
  });

  it("answers a dry run and rolls it back (the revert's copy-back preview)", async () => {
    const { catalogue } = setup();
    const { zohoId } = await original();
    const id = requireDefined((await catalogue.apply(request(zohoId))).listingArtworkId, "id");
    const preview = await catalogue.apply(
      request(
        zohoId,
        {
          listingArtworkId: id,
          reason: "reverted_from_zoho_master",
          createIfMissing: false,
          dryRun: true,
        },
        { title: "Edited in Zoho after the flip" },
      ),
    );
    expect(preview).toMatchObject({ outcome: "applied", changed: ["title"] });
    expect((await listing(id)).title).toBe("Harbour at dusk, prints");
  });

  it("makes a companion from its main run's listing, and never makes one on the copy-back", async () => {
    const { catalogue } = setup();
    const { zohoId } = await original();
    const mainId = requireDefined((await catalogue.apply(request(zohoId))).listingArtworkId, "m");
    const companion = await catalogue.apply(
      request(
        zohoId,
        { zohoRecordId: "7000002", role: "companion", mainListingArtworkId: mainId },
        {
          printSize: "A3",
          printPaper: "HAH",
          edition: { type: "open", ratio: { buyer: 10, artist: 10, lax: 4 } },
          proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
        },
      ),
    );
    expect(companion.refusal).toBeNull();
    expect(companion.outcome).toBe("created");
    const companionId = requireDefined(companion.listingArtworkId, "c");
    expect(await listing(companionId)).toMatchObject({
      runRole: "companion",
      mainRunArtworkId: mainId,
      runKind: "open",
      printSize: "A3",
      printPaper: "HAH",
    });
    const copyBack = await catalogue.apply(
      request(zohoId, { createIfMissing: false, reason: "reverted_from_zoho_master" }),
    );
    expect(copyBack.refusal?.code).toBe("listing_missing");
  });

  it("refuses a listing that is printed from another original", async () => {
    const { catalogue } = setup();
    const first = await original();
    const second = await original();
    const id = requireDefined(
      (await catalogue.apply(request(first.zohoId))).listingArtworkId,
      "id",
    );
    const wrong = await catalogue.apply(request(second.zohoId, { listingArtworkId: id }));
    expect(wrong.refusal?.code).toBe("listing_mismatch");
  });

  it("refuses a main run whose original has no lax art listing", async () => {
    const { catalogue } = setup();
    const none = await catalogue.apply(request("4600000000000000999"));
    expect(none.refusal?.code).toBe("original_listing_missing");
  });
});
