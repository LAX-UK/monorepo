import { randomUUID } from "node:crypto";
import {
  ArtworkOfferLock,
  type ArtworkRegisterEntry,
  BID_LOT_CATEGORY_MAP,
  auctionOfferBlockers,
  bidLotPrefill,
} from "@auction/artwork-register-contracts";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import { legalEntity, lot, sale, shopParty, user } from "@auction/db/schema";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleCodeRegistryStore,
  DrizzleConsignorAgreementStore,
  DrizzleZohoCatalogueHoldStore,
  DrizzleZohoCatalogueRecordLock,
  DrizzleZohoCatalogueSyncStore,
  DrizzleZohoListingLock,
  DrizzleZohoListingSourceReader,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import { eq, inArray, sql } from "drizzle-orm";
import type { Logger } from "pino";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lotCreatedReader } from "../../../container/create-zoho-catalogue-sync.js";
import { createDrizzleCrmDealNamingReader } from "../../crm/crm-deal-naming-reader.js";
import { GallerySaleRecorder } from "../artwork/gallery-sale.js";
import { ListingLinks } from "../artwork/listing/listing-links.js";
import type { ZohoListingProducts } from "../artwork/listing/zoho-listing-products.js";
import { ZohoListingSync } from "../artwork/listing/zoho-listing-sync.js";
import type { ZohoStatusProducts } from "../artwork/status/zoho-status-products.js";
import { ZohoStatusSync } from "../artwork/status/zoho-status-sync.js";
import {
  OFFER_CHANGED_EVENT,
  STOCK_CODE_ASSIGNED_EVENT,
  ZohoArtworkWritebackService,
} from "../artwork/zoho-artwork-writeback-service.js";
import type { ZohoProductWriter } from "../artwork/zoho-product-writer.js";
import { CatalogueLiveApply, type CatalogueLiveZoho } from "./catalogue-live-apply.js";
import { ZohoCatalogueSyncService } from "./catalogue-sync-service.js";
import { creditFloorOf } from "./credit-floor.js";
import {
  createDrizzleDerivedCodeRegistryReader,
  createStoredOrDerivedCodeRegistryReader,
} from "./drizzle-derived-code-registry.reader.js";
import { toCatalogueOriginal } from "./to-catalogue-records.js";
import type { ZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

/*
 * Bid items end to end (zoho-catalogue-master 2.4, PR 5): a watch from Zoho intake to a draft lot
 * with prefilled fields, to sold; a jewel held for restricted material, cleared, to unsold, and
 * held again when Zoho's value changes after the clearance. Status, LAX_Listing, LAX_Consignor,
 * LAX_Estimate and LAX_Sync_State are checked on the Zoho record at each step. The worker's parts
 * run as worker_app; what LAX Admin and LAX Bid do (consignor, lots, clearance) runs as the owner.
 * Zoho is an in-memory record per Product: nothing reaches a real Zoho org.
 */

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/** One Products record per id, as Zoho holds it. */
type ZohoRow = Record<string, unknown> & { id: string };

describe.skipIf(!ownerUrl || !workerUrl)(
  "Bid items from Zoho to sold and unsold (Postgres, worker_app)",
  { timeout: 120_000 },
  () => {
    const tag = randomUUID().slice(0, 8);
    const rows = new Map<string, ZohoRow>();
    const watchId = `${Date.now()}1`;
    const jewelId = `${Date.now()}2`;
    let makerCode = "";
    let clock = new Date("2025-12-01T09:00:00.000Z");
    const now = () => clock;
    const later = (minutes: number) => {
      clock = new Date(clock.getTime() + minutes * 60_000);
    };
    const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), child: vi.fn() };
    const zohoField = (id: string, field: string) => rows.get(id)?.[field] ?? null;

    /** A Zoho save: the fields change and Modified_Time moves on. */
    function save(id: string, fields: Record<string, unknown>) {
      const row = rows.get(id);
      if (!row) throw new Error(`no Zoho row ${id}`);
      later(1);
      Object.assign(row, fields, { Modified_Time: clock.toISOString() });
    }

    const reader: ZohoCatalogueMasterReader = {
      fetchPrintRun: async () => null,
      fetchOriginal: async (id) => {
        const row = rows.get(id);
        return row ? toCatalogueOriginal(row, new Map(), { bidItems: true }) : null;
      },
      async *printRunsModifiedSince() {},
      async *originalsModifiedSince() {
        yield [...rows.values()].flatMap(
          (row) => toCatalogueOriginal(row, new Map(), { bidItems: true }) ?? [],
        );
      },
      runsOfOriginal: async () => [],
      probePrintProducts: async () => undefined,
    };

    const unused = async (): Promise<never> => {
      throw new Error("print runs are not part of this test");
    };
    const liveZoho: CatalogueLiveZoho = {
      liveProduct: async (id) => {
        const row = rows.get(id);
        if (!row) return null;
        return {
          id,
          stockCode: (row.Reference_Stock_Code as string | undefined) ?? null,
          laxSyncState: (row.LAX_Sync_State as string | undefined) ?? null,
          laxSyncIssue: (row.LAX_Sync_Issue as string | undefined) ?? null,
        };
      },
      updateProduct: async (id, write) => {
        Object.assign(rows.get(id) ?? {}, write);
      },
      liveRun: unused,
      updatePrintRun: unused,
      upsertLedger: unused,
      ledgerByKey: unused,
    };

    // The Status write-back, the listing and the stock-code write-back read and write the same rows.
    const productWriter: ZohoProductWriter = {
      async read(productId) {
        const row = rows.get(productId);
        return row
          ? {
              stockCode: (row.Reference_Stock_Code as string | undefined) ?? null,
              modifiedAt: null,
            }
          : null;
      },
      async update(productId, values) {
        Object.assign(rows.get(productId) ?? {}, values);
      },
    };
    const statusProducts: ZohoStatusProducts = {
      async read(productIds) {
        return new Map(
          productIds.flatMap((id) => {
            const row = rows.get(id);
            return row ? [[id, { status: (row.Status as string) ?? null, modifiedAt: null }]] : [];
          }),
        );
      },
      async write(productId, status) {
        Object.assign(rows.get(productId) ?? {}, { Status: status });
      },
    };
    const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);
    const listingProducts: ZohoListingProducts = {
      async read(productIds) {
        return new Map(
          productIds.flatMap((id) => {
            const row = rows.get(id);
            if (!row) return [];
            return [
              [
                id,
                {
                  value: text(row.LAX_Listing),
                  detail: text(row.LAX_Listing_Detail),
                  link: text(row.LAX_Listing_Link),
                  updatedAt: text(row.LAX_Listing_Updated)
                    ? new Date(row.LAX_Listing_Updated as string)
                    : null,
                  consignor: text(row.LAX_Consignor),
                  estimate: text(row.LAX_Estimate),
                },
              ],
            ];
          }),
        );
      },
      async update(updates) {
        for (const update of updates)
          Object.assign(rows.get(update.productId) ?? {}, update.fields);
        return updates.map((update) => ({ productId: update.productId, ok: true as const }));
      },
    };

    // biome-ignore lint/style/noNonNullAssertion: gated by the describe
    const workerDb = createDb(workerUrl!);
    // biome-ignore lint/style/noNonNullAssertion: gated by the describe
    const ownerDb = createDb(ownerUrl!);
    const register = new DrizzleArtworkRegisterRepository(workerDb);
    const ownerRegister = new DrizzleArtworkRegisterRepository(ownerDb);
    const consignors = new DrizzleConsignorAgreementStore(ownerDb);
    const sources = new DrizzleZohoListingSourceReader(workerDb);
    const lock = () => new DrizzleZohoListingLock(zohoListingLockPool(workerDb));
    const offers = new ArtworkOfferLock(ownerRegister, now);

    function catalogue() {
      const holds = new DrizzleZohoCatalogueHoldStore(workerDb);
      const store = new DrizzleZohoCatalogueSyncStore(workerDb);
      const live = new CatalogueLiveApply({
        zoho: liveZoho,
        shop: { apply: unused },
        lax: { run: async () => null },
        listings: { listingFor: async () => null },
        register,
        holds,
        productLock: lock(),
        recheck: { request: async () => {} },
        log,
        now,
      });
      return new ZohoCatalogueSyncService({
        mode: "live",
        allowlist: new Set([watchId, jewelId]),
        reader,
        register,
        shop: {
          listingFor: async () => null,
          salesOf: unused,
        } as never,
        registry: createStoredOrDerivedCodeRegistryReader(
          new DrizzleCodeRegistryStore(workerDb),
          createDrizzleDerivedCodeRegistryReader(workerDb),
        ),
        report: store,
        watermark: store,
        ledger: store,
        creditsRemaining: () => 40_000,
        creditFloor: creditFloorOf(50_000, 20),
        log,
        now,
        live,
        lock: new DrizzleZohoCatalogueRecordLock(zohoListingLockPool(workerDb)),
        holds,
        bidItems: { mode: "live", lotCreatedFor: lotCreatedReader(workerDb) },
      });
    }

    const statusSync = new ZohoStatusSync({
      mode: "live",
      sources,
      register,
      products: statusProducts,
      lock: lock(),
      log: log as unknown as Logger,
      now,
    });
    const writeback = new ZohoArtworkWritebackService({
      mode: "live",
      products: productWriter,
      register,
      status: statusSync,
      sources,
      lock: lock(),
      log: log as unknown as Logger,
      now,
    });
    const listing = new ZohoListingSync({
      mode: "live",
      sources,
      laxArt: { find: async () => [] },
      products: listingProducts,
      lock: lock(),
      links: new ListingLinks({
        artPublicUrl: "https://lax.art",
        laxAdminUrl: "https://admin.lax.art",
        bidPublicUrl: "https://lax.bid",
      }),
      log: log as unknown as Logger,
      now,
      bidItems: true,
    });

    const userId = `bid-items-${tag}`;
    const sellerId = randomUUID();
    const partyId = randomUUID();
    const saleId = randomUUID();
    const lotIds = { watch: randomUUID(), jewel: randomUUID() };
    let entries: { watch: ArtworkRegisterEntry; jewel: ArtworkRegisterEntry };

    /** Every LAX → Zoho writer for one record, as their events would run them. */
    async function writeToZoho(entry: ArtworkRegisterEntry) {
      const payload = { registerId: entry.id };
      await writeback.deliver({ eventType: STOCK_CODE_ASSIGNED_EVENT, payload });
      await writeback.deliver({ eventType: OFFER_CHANGED_EVENT, payload });
      await listing.sync([entry.id]);
    }

    async function pass() {
      later(5);
      const result = await catalogue().runNightly();
      if (!result.ran) throw new Error("the catalogue pass did not run");
    }

    async function reload(entry: ArtworkRegisterEntry): Promise<ArtworkRegisterEntry> {
      const found = await register.findById(entry.id);
      if (!found) throw new Error("register entry gone");
      return found;
    }

    async function makeLot(id: string, entry: ArtworkRegisterEntry, estimate: [string, string]) {
      const prefill = bidLotPrefill({ ...entry, bidItem: entry.bidItem ?? never() });
      await ownerDb.insert(lot).values({
        id,
        saleId,
        artworkRegisterId: entry.id,
        title: prefill.title,
        description: prefill.description,
        images: [],
        auctionType: "english",
        startingPrice: "1000.00",
        currentPrice: "1000.00",
        startTime: new Date("2025-12-14T18:00:00Z"),
        endTime: new Date("2025-12-16T20:00:00Z"),
        sellerLegalEntityId: sellerId,
        status: "draft",
        marketingDetails: { estimate: { low: estimate[0], high: estimate[1], currency: "GBP" } },
      });
      return prefill;
    }

    function never(): never {
      throw new Error("a Bid item has its facts");
    }

    beforeAll(async () => {
      // biome-ignore lint/style/noNonNullAssertion: gated by the describe
      await applyApplicationRoleGrants(ownerUrl!);
      // A maker code free in this shared database, so the watch series is this run's alone.
      const taken = new Set(
        (
          await ownerDb.execute<{ code: string }>(sql`select code from artwork_code_registry_maker`)
        ).rows.map((r) => r.code),
      );
      for (let i = 0; !makerCode; i += 1) {
        const n = (Number.parseInt(tag.slice(0, 4), 16) + i * 13) % 17_576;
        const candidate = `Z${[676, 26, 1].map((d) => String.fromCharCode(65 + (Math.floor(n / d) % 26))).join("")}`;
        if (!taken.has(candidate)) makerCode = candidate;
      }
      await ownerDb.execute(
        sql`insert into artwork_code_registry_maker (code, name, added_by, added_at) values (${makerCode}, ${`Rolex ${tag}`}, 'staff:admin', now())`,
      );
      const stamp = clock.toISOString();
      rows.set(watchId, {
        id: watchId,
        Product_Name: "Rolex Submariner 16610",
        Item_Type: "Watch",
        Maker: "Rolex",
        Maker_Code: makerCode,
        Materials: "Stainless steel",
        Dimensions: "40 mm",
        Year: 1998,
        Status: "Available",
        Unit_Price: 7500,
        Restricted_Material: "None",
        Proposed_Consignor: { id: "C-77", name: "Jane Consignor" },
        Watch_Model: "Submariner",
        Watch_Reference: "16610",
        Serial_Number: "T123456",
        Movement: "Automatic",
        Case_Diameter_mm: 40,
        Box_And_Papers: "Box and papers",
        Modified_Time: stamp,
      });
      rows.set(jewelId, {
        id: jewelId,
        Product_Name: "Victorian mourning brooch",
        Item_Type: "Jewellery",
        Materials: "Gold, carved ivory",
        Status: "Available",
        Restricted_Material: "Ivory",
        Jewellery_Type: "Brooch",
        Metal: "Yellow gold",
        Modified_Time: stamp,
      });
      await ownerDb.insert(user).values({
        id: userId,
        name: "Seller",
        email: `${userId}@integration.test`,
        emailVerified: true,
        createdAt: clock,
        updatedAt: clock,
      });
      await ownerDb.insert(legalEntity).values({
        id: sellerId,
        displayName: "LAX",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: userId,
        status: "approved",
      });
      await ownerDb.insert(sale).values({
        id: saleId,
        title: `Watches and jewellery ${tag}`,
        createdByLegalEntityId: sellerId,
        status: "scheduled",
        startTime: new Date("2025-12-14T18:00:00Z"),
        endTime: new Date("2025-12-16T20:00:00Z"),
      });
      await ownerDb.insert(shopParty).values({ id: partyId, displayName: "Jane Consignor" });
    });

    /**
     * Removes what this file made, so the other packages' tests sharing the database (and the 0416
     * and 0407 rollbacks, refused while a Bid item or a consignor exists) start clean. The history
     * and consignor tables refuse deletes for every role, so the owner turns their triggers off for
     * the clean-up, as the consignor agreement tests do.
     */
    afterAll(async () => {
      await ownerDb.delete(lot).where(inArray(lot.id, [lotIds.watch, lotIds.jewel]));
      const ids = Object.values(entries ?? {}).map((entry) => entry.id);
      if (ids.length > 0) {
        const list = sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`, `,
        );
        await ownerDb.transaction(async (tx) => {
          await tx.execute(
            sql`ALTER TABLE artwork_consignor_link DISABLE TRIGGER artwork_consignor_link_append_only`,
          );
          await tx.execute(
            sql`ALTER TABLE artwork_register_event DISABLE TRIGGER artwork_register_event_append_only`,
          );
          await tx.execute(sql`DELETE FROM artwork_consignor_link WHERE register_id IN (${list})`);
          await tx.execute(sql`DELETE FROM artwork_register_event WHERE register_id IN (${list})`);
          await tx.execute(
            sql`ALTER TABLE artwork_register_event ENABLE TRIGGER artwork_register_event_append_only`,
          );
          await tx.execute(
            sql`ALTER TABLE artwork_consignor_link ENABLE TRIGGER artwork_consignor_link_append_only`,
          );
          await tx.execute(
            sql`DELETE FROM artwork_register_conflict WHERE register_id IN (${list})`,
          );
          await tx.execute(sql`DELETE FROM artwork_register WHERE id IN (${list})`);
        });
      }
      await ownerDb.execute(
        sql`DELETE FROM zoho_catalogue_hold WHERE zoho_record_id IN (${watchId}, ${jewelId})`,
      );
      await ownerDb.delete(shopParty).where(eq(shopParty.id, partyId));
      // The maker code stays: the code registries are append-only (0415), and beforeAll picks a
      // code free in this database, so a re-run takes another.
      await ownerDb.delete(sale).where(eq(sale.id, saleId));
      await ownerDb.delete(legalEntity).where(eq(legalEntity.id, sellerId));
      await ownerDb.delete(user).where(eq(user.id, userId));
    });

    it("has every LAX Bid category the Bid item map names, from migrations alone", async () => {
      // Review finding 6: `design-decorative-arts` was only in the dev and demo seeds. CI runs this
      // on a database built by db:migrate with no seed, as production is.
      const slugs = new Set<string>([
        BID_LOT_CATEGORY_MAP.watch.default,
        BID_LOT_CATEGORY_MAP.jewellery.default,
        BID_LOT_CATEGORY_MAP.object.default,
        ...Object.values(BID_LOT_CATEGORY_MAP.object.byObjectType),
      ]);
      const found = await workerDb.execute<{ slug: string }>(
        sql`select slug from category where slug in (${sql.join(
          [...slugs].map((slug) => sql`${slug}`),
          sql`, `,
        )})`,
      );
      expect(new Set(found.rows.map((row) => row.slug))).toEqual(slugs);
    });

    it("registers a watch from Zoho intake with a LAX-OBJ code from the maker registry", async () => {
      await pass();
      const watch = await register.findByZohoProductId(watchId);
      const jewel = await register.findByZohoProductId(jewelId);
      if (!watch || !jewel) throw new Error("not registered");
      entries = { watch, jewel };
      expect(watch.kind).toBe("object");
      expect(watch.stockCode).toBe(`LAX-OBJ-WAT-${makerCode}-25-0001`);
      expect(jewel.stockCode).toMatch(/^LAX-OBJ-JWL-GEN-25-\d{4}$/);
      expect(watch.artist).toEqual({ zohoArtistId: null, name: "Rolex", code: "WAT" });
      expect(watch.bidItem).toMatchObject({
        itemType: "watch",
        maker: "Rolex",
        restrictedMaterial: "None",
        proposedConsignor: { zohoContactId: "C-77", name: "Jane Consignor" },
        details: { materials: "Stainless steel" },
      });
      // Until the stock-code write-back lands, Zoho shows Waiting for LAX.
      expect(zohoField(watchId, "LAX_Sync_State")).toBe("Waiting for LAX");
      // The jewel is registered but held: restricted material waits for an Administrator.
      expect(zohoField(jewelId, "LAX_Sync_State")).toBe("Held");
      expect(zohoField(jewelId, "LAX_Sync_Issue")).toContain("Restricted_Material is Ivory");
    });

    it("writes the code back, then shows Applied, Not offered and Available", async () => {
      await writeToZoho(entries.watch);
      expect(zohoField(watchId, "Reference_Stock_Code")).toBe(entries.watch.stockCode);
      save(watchId, {});
      await pass();
      expect(zohoField(watchId, "LAX_Sync_State")).toBe("Applied");
      expect(zohoField(watchId, "LAX_Sync_Issue")).toBeNull();
      expect(zohoField(watchId, "Status")).toBe("Available");
      expect(zohoField(watchId, "LAX_Listing")).toBe("Not offered");
      expect(zohoField(watchId, "LAX_Consignor")).toBeNull();
      expect(zohoField(watchId, "LAX_Estimate")).toBeNull();
    });

    it("writes LAX_Consignor from the consignor LAX holds, never from Zoho's proposal", async () => {
      const set = await consignors.setConsignor({
        registerId: entries.watch.id,
        consignor: { kind: "client", partyId },
        reason: null,
        actor: "staff:admin",
        now: clock,
      });
      expect(set.ok).toBe(true);
      await writeToZoho(entries.watch);
      expect(zohoField(watchId, "LAX_Consignor")).toBe(`Jane Consignor (LAX client ${partyId})`);
      // The event that tells the listing writer, naming the record only.
      const events = await ownerDb.execute<{ payload: unknown }>(
        sql`select payload from domain_events where aggregate_id = ${entries.watch.id} and event_type = 'artwork_register.consignor_changed'`,
      );
      expect(events.rows.map((r) => r.payload)).toEqual([
        { schemaVersion: 1, registerId: entries.watch.id },
      ]);
      // The consignment deal's facts, read as worker_app (0416's column grant on the consignor).
      const deal = await createDrizzleCrmDealNamingReader(workerDb).forConsignment?.({
        registerId: entries.watch.id,
      });
      expect(deal).toMatchObject({
        clientName: "Jane Consignor",
        stockCode: entries.watch.stockCode,
        artworkKind: "object",
        subjectId: null,
        consignor: "client",
      });
    });

    it("prefills the draft lot from Zoho's facts and shows it, without the estimate yet", async () => {
      const watch = await reload(entries.watch);
      expect(auctionOfferBlockers(watch, null)).toEqual([]);
      const prefill = await makeLot(lotIds.watch, watch, ["6000.00", "8000.00"]);
      expect(prefill).toEqual({
        title: "Rolex Submariner 16610",
        makerName: "Rolex",
        medium: "Stainless steel",
        dimensions: "40 mm",
        year: 1998,
        description:
          "Model: Submariner\nReference: 16610\nMovement: Automatic\nCase diameter: 40 mm\nBox and papers: Box and papers",
        provenance: null,
        categorySlug: "watches-clocks",
      });
      expect(prefill.description).not.toContain("T123456");
      await writeToZoho(watch);
      expect(zohoField(watchId, "LAX_Listing")).toBe("Draft lot in LAX Bid");
      expect(zohoField(watchId, "Status")).toBe("Available");
      // Review finding 17: the estimate is sent once the lot is published, not while it is a draft.
      expect(zohoField(watchId, "LAX_Estimate")).toBeNull();
    });

    it("publishing the lot shows In Auction and the sale in Zoho", async () => {
      await ownerDb.update(lot).set({ status: "scheduled" }).where(eq(lot.id, lotIds.watch));
      later(1);
      await offers.offer(
        { registerId: entries.watch.id },
        { kind: "bid_lot", id: lotIds.watch },
        "staff:u1",
      );
      await writeToZoho(entries.watch);
      expect(zohoField(watchId, "Status")).toBe("In Auction");
      expect(zohoField(watchId, "LAX_Listing")).toBe("In a LAX Bid sale — upcoming");
      expect(zohoField(watchId, "LAX_Estimate")).toBe("£6,000 – £8,000 (sale 14 Dec)");
      expect(zohoField(watchId, "LAX_Consignor")).toBe(`Jane Consignor (LAX client ${partyId})`);
    });

    it("a sold lot shows Sold in LAX Bid, and the estimate is cleared", async () => {
      await ownerDb.update(lot).set({ status: "ended" }).where(eq(lot.id, lotIds.watch));
      later(1);
      const sold = await offers.markSold(
        { registerId: entries.watch.id },
        { kind: "bid_lot", id: lotIds.watch },
        "system",
      );
      expect(sold.status).toBe("moved");
      await writeToZoho(entries.watch);
      expect(zohoField(watchId, "Status")).toBe("Sold");
      expect(zohoField(watchId, "LAX_Listing")).toBe("Sold in LAX Bid");
      expect(zohoField(watchId, "LAX_Estimate")).toBeNull();
      expect(zohoField(watchId, "LAX_Consignor")).toBe(`Jane Consignor (LAX client ${partyId})`);
      // Item_Type is fixed once a lot exists: a change is held, never applied.
      save(watchId, { Item_Type: "Jewellery" });
      await pass();
      expect(zohoField(watchId, "LAX_Sync_State")).toBe("Held");
      expect((await reload(entries.watch)).bidItem?.itemType).toBe("watch");
      save(watchId, { Item_Type: "Watch" });
      await pass();
      expect(zohoField(watchId, "LAX_Sync_State")).toBe("Applied");
    });

    it("holds the jewel until an Administrator clears Ivory; the hold then closes from LAX", async () => {
      const jewel = await reload(entries.jewel);
      expect(auctionOfferBlockers(jewel, null).map((b) => b.reason)).toEqual([
        "restricted_material",
      ]);
      // Its stock code was written back as soon as it was registered.
      await writeToZoho(jewel);
      expect(zohoField(jewelId, "LAX_Sync_State")).toBe("Held");
      const cleared = await ownerRegister.clearRestrictedMaterial({
        registerId: jewel.id,
        expected: "Ivory",
        reason: "Antique, pre-1947; certificate on file",
        actor: "staff:admin",
        now: clock,
      });
      expect(cleared.ok).toBe(true);
      // The LAX-side re-check (the 15-minute safety net) closes the hold without a Zoho edit.
      await catalogue().recheckWaiting({ waitsFor: ["restricted_material_cleared"] });
      await writeToZoho(jewel);
      expect(zohoField(jewelId, "LAX_Sync_State")).toBe("Applied");
      expect(zohoField(jewelId, "LAX_Sync_Issue")).toBeNull();
      expect(auctionOfferBlockers(await reload(jewel), null)).toEqual([]);
    });

    it("an unsold lot withdraws the jewel (Withdrawn, then Available after 30 days), LAX as consignor", async () => {
      await consignors.setConsignor({
        registerId: entries.jewel.id,
        consignor: { kind: "lax" },
        reason: null,
        actor: "staff:admin",
        now: clock,
      });
      const jewel = await reload(entries.jewel);
      // LAX's own stock: the consignment deal reads no client, so an earlier client's deal is ended.
      expect(
        await createDrizzleCrmDealNamingReader(workerDb).forConsignment?.({ registerId: jewel.id }),
      ).toMatchObject({
        consignor: "lax",
        clientName: null,
        subjectId: null,
        artworkKind: "object",
      });
      const prefill = await makeLot(lotIds.jewel, jewel, ["800.00", "1200.00"]);
      expect(prefill.categorySlug).toBe("jewellery");
      expect(prefill.description).toBe("Type: Brooch\nMetal: Yellow gold");
      await ownerDb.update(lot).set({ status: "scheduled" }).where(eq(lot.id, lotIds.jewel));
      later(1);
      await offers.offer(
        { registerId: jewel.id },
        { kind: "bid_lot", id: lotIds.jewel },
        "staff:u1",
      );
      await writeToZoho(jewel);
      expect(zohoField(jewelId, "Status")).toBe("In Auction");
      expect(zohoField(jewelId, "LAX_Consignor")).toBe("LAX owns this item");
      expect(zohoField(jewelId, "LAX_Estimate")).toBe("£800 – £1,200 (sale 14 Dec)");

      // Ended with no winner: the lot comes back and the jewel is not offered.
      await ownerDb.update(lot).set({ status: "ended" }).where(eq(lot.id, lotIds.jewel));
      later(1);
      await offers.withdraw(
        { registerId: jewel.id },
        { kind: "bid_lot", id: lotIds.jewel },
        "system",
      );
      await writeToZoho(jewel);
      const back = await reload(jewel);
      expect(back.offer.state).toBe("withdrawn");
      expect(zohoField(jewelId, "Status")).toBe("Withdrawn");
      expect(zohoField(jewelId, "LAX_Listing")).toMatch(/^Withdrawn/);
      expect(zohoField(jewelId, "LAX_Estimate")).toBeNull();
      expect(zohoField(jewelId, "LAX_Consignor")).toBe("LAX owns this item");
    });

    it("holds the jewel again when Zoho changes Restricted_Material after the clearance", async () => {
      save(jewelId, { Restricted_Material: "Tortoiseshell" });
      await pass();
      const jewel = await reload(entries.jewel);
      expect(jewel.bidItem).toMatchObject({
        restrictedMaterial: "Tortoiseshell",
        restrictedMaterialCleared: null,
      });
      expect(zohoField(jewelId, "LAX_Sync_State")).toBe("Held");
      expect(zohoField(jewelId, "LAX_Sync_Issue")).toContain(
        "Restricted_Material is Tortoiseshell",
      );
      expect(auctionOfferBlockers(jewel, null).map((b) => b.reason)).toEqual([
        "restricted_material",
      ]);
      // Going back to the cleared value does not bring the clearance back: it lapsed.
      save(jewelId, { Restricted_Material: "Ivory" });
      await pass();
      expect(zohoField(jewelId, "LAX_Sync_State")).toBe("Held");
      expect((await reload(jewel)).bidItem?.restrictedMaterialCleared).toBeNull();
    });

    it("drops the clearance when Restricted_Material changes in the same edit as a held field", async () => {
      // Review finding 1: cleared for Ivory, then one Zoho edit sets Tortoiseshell and an unknown
      // Maker_Code. The record is held for the maker, but the material must still reach the
      // register, so "Offer at auction" is refused and the stale value cannot be cleared.
      const before = await reload(entries.jewel);
      expect(before.bidItem?.restrictedMaterial).toBe("Ivory");
      const cleared = await ownerRegister.clearRestrictedMaterial({
        registerId: before.id,
        expected: "Ivory",
        reason: "Antique, pre-1947; certificate on file",
        actor: "staff:admin",
        now: clock,
      });
      expect(cleared.ok).toBe(true);
      expect(auctionOfferBlockers(await reload(before), null)).toEqual([]);

      save(jewelId, { Restricted_Material: "Tortoiseshell", Maker_Code: "QQQ9" });
      await pass();
      const held = await reload(before);
      expect(held.bidItem).toMatchObject({
        restrictedMaterial: "Tortoiseshell",
        restrictedMaterialCleared: null,
      });
      expect(auctionOfferBlockers(held, null).map((b) => b.reason)).toContain(
        "restricted_material",
      );
      expect(
        await ownerRegister.clearRestrictedMaterial({
          registerId: held.id,
          expected: "Ivory",
          reason: "stale",
          actor: "staff:admin",
          now: clock,
        }),
      ).toEqual({ ok: false, reason: "value_changed" });
      expect(zohoField(jewelId, "LAX_Sync_State")).toBe("Held");
      // Review finding 2: publishing (or re-offering) a lot runs the offer lock, which now refuses.
      await expect(
        offers.offer({ registerId: held.id }, { kind: "bid_lot", id: lotIds.jewel }, "staff:u1"),
      ).rejects.toMatchObject({ reason: "restricted_material" });
      expect((await reload(before)).offer.state).toBe("withdrawn");

      // The second reviewer's case: an unknown picklist value with the record still held.
      save(jewelId, { Restricted_Material: "Coral" });
      await pass();
      const coral = await reload(before);
      expect(coral.bidItem?.restrictedMaterial).toBe("Coral");
      expect(auctionOfferBlockers(coral, null).map((b) => b.reason)).toContain(
        "restricted_material",
      );
      // A second pass over the same Zoho version changes nothing (idempotent).
      await pass();
      expect((await reload(before)).version).toBe(coral.version);

      // Put Zoho back as the maker hold found it, so the record applies again.
      save(jewelId, { Restricted_Material: "Ivory", Maker_Code: null });
      await pass();
      expect((await reload(before)).bidItem?.restrictedMaterial).toBe("Ivory");
    });

    it("records a jewel Zoho shows as Sold as sold in the gallery (review finding 7)", async () => {
      // Without this the register kept it not offered while Zoho said Sold: a nightly conflict.
      save(jewelId, { Status: "Sold" });
      await pass();
      const jewel = await reload(entries.jewel);
      expect(jewel.catalogueStatus).toBe("Sold");
      const gallery = new GallerySaleRecorder({
        mode: "live",
        register,
        log: log as unknown as Logger,
      });
      // The sweep looks at the whole register (other files share the database), so the jewel is
      // checked by itself.
      expect((await gallery.sweep(clock)).recorded).toBeGreaterThanOrEqual(1);
      const sold = await reload(jewel);
      expect(sold.offer).toEqual({ state: "sold", ref: { kind: "gallery_sale", id: jewelId } });
      await writeToZoho(sold);
      expect(zohoField(jewelId, "LAX_Listing")).toBe("Sold in the gallery");
      // Recorded once: a second sweep leaves the jewel as it is.
      await gallery.sweep(clock);
      expect((await reload(jewel)).version).toBe(sold.version);
    });
  },
);
