import { randomInt, randomUUID } from "node:crypto";
import type {
  PrintCatalogueApplyAnswer,
  PrintCatalogueApplyRequest,
} from "@auction/artwork-register-contracts";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import type { ZohoCatalogueOutcome } from "@auction/persistence/interfaces";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleCodeRegistryStore,
  DrizzleZohoCatalogueHoldStore,
  DrizzleZohoCatalogueMigrationStore,
  DrizzleZohoCatalogueRecordLock,
  DrizzleZohoCatalogueSyncStore,
  DrizzleZohoCutoverLock,
  DrizzleZohoListingLock,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDrizzleOrderFulfilmentFactsReader } from "../fulfilment/drizzle-order-fulfilment-facts.reader.js";
import { CatalogueLiveApply, type PrintCatalogueShop } from "./catalogue-live-apply.js";
import type { CataloguePrintRun } from "./catalogue-records.js";
import { ZohoCatalogueSyncService } from "./catalogue-sync-service.js";
import { backfillCodeRegistry } from "./code-registry-backfill.js";
import { creditFloorOf } from "./credit-floor.js";
import {
  createDrizzleDerivedCodeRegistryReader,
  createStoredOrDerivedCodeRegistryReader,
} from "./drizzle-derived-code-registry.reader.js";
import { createDrizzlePrintRunLaxFactsReader } from "./drizzle-print-run-lax-facts.reader.js";
import { CatalogueCopyBackService } from "./migration/catalogue-copy-back-service.js";
import { CrmCatalogueMigrationZoho } from "./migration/crm-catalogue-migration-zoho.js";
import { createDrizzleCatalogueMigrationLaxReader } from "./migration/drizzle-migration-lax-reader.js";
import { FakeZohoCrm } from "./migration/fake-zoho-crm.fixture.js";
import {
  toCatalogueOriginal,
  toCataloguePrintRun,
  toCatalogueSiblingRun,
} from "./to-catalogue-records.js";
import type { ZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/** A Zoho-like id, unique per test run (the database is shared by every integration file). */
const zid = (n: number) =>
  `${Date.now()}${String(randomInt(0, 1_000_000)).padStart(6, "0")}${String(n).padStart(4, "0")}`;
// A year before the other catalogue files' fixed clocks: they share this database and read the
// latest nightly pass, which must stay theirs.
const T = new Date("2025-11-24T09:00:00.000Z");
const DAY = 86_400_000;

/**
 * LAX Shop faked at the inventory route for the worker's test: it makes and changes the listing rows
 * the worker's readers read, as shop-api's apply would (shop-api's own test covers its rules).
 */
class FakeShop implements PrintCatalogueShop {
  readonly calls: PrintCatalogueApplyRequest[] = [];
  readonly created: string[] = [];
  constructor(
    private readonly owner: pg.Pool,
    private readonly artistId: string,
    private readonly tag: string,
  ) {}

  async apply(request: PrintCatalogueApplyRequest): Promise<PrintCatalogueApplyAnswer> {
    this.calls.push(request);
    const f = request.fields;
    const numbered = f.edition.type === "numbered" ? f.edition : null;
    const open = f.edition.type === "open" ? f.edition : null;
    const columns: Record<string, unknown> = {
      title: f.title,
      run_kind: numbered ? "limited" : "open",
      run_size: numbered?.size ?? null,
      alloc_buyer: numbered?.allocation.buyer ?? null,
      alloc_artist: numbered?.allocation.artist ?? null,
      alloc_lax: numbered?.allocation.lax ?? null,
      open_ratio_buyer: open?.ratio.buyer ?? null,
      open_ratio_artist: open?.ratio.artist ?? null,
      open_ratio_lax: open?.ratio.lax ?? null,
      print_size: f.printSize,
      print_paper: f.printPaper,
      print_price_pence: f.printPricePence,
      frames_offered: f.framesOffered,
      proofs_kept_ap: f.proofsKept.ap,
    };
    const names = Object.keys(columns);
    if (!request.listingArtworkId) {
      const { rows } = await this.owner.query<{ id: string }>(
        "select id from shop_artwork where zoho_product_id = $1 and run_kind is null",
        [request.originalZohoId],
      );
      const original = rows[0];
      if (!original) {
        return refusal("original_listing_missing");
      }
      const id = randomUUID();
      await this.owner.query(
        `insert into shop_artwork (id, slug, artist_id, eligible_for_edition_allocation, import_key,
           source_original_artwork_id, run_role, run_template, published_at, ${names.join(", ")})
         values ($1, $2, $3, true, $4, $5, 'main', 'custom', null, ${names.map((_, i) => `$${i + 6}`).join(", ")})`,
        [
          id,
          `live-${this.tag}-${id.slice(0, 8)}`,
          this.artistId,
          `live:${this.tag}:${id}`,
          original.id,
          ...Object.values(columns),
        ],
      );
      this.created.push(id);
      return { outcome: "created", listingArtworkId: id, changed: [], refusal: null };
    }
    const { rows } = await this.owner.query<Record<string, unknown>>(
      `select ${names.join(", ")} from shop_artwork where id = $1`,
      [request.listingArtworkId],
    );
    const row = rows[0];
    if (!row) return refusal("listing_missing");
    const changed = names.filter(
      (name) => JSON.stringify(row[name]) !== JSON.stringify(columns[name]),
    );
    if (changed.length === 0) {
      return {
        outcome: "unchanged",
        listingArtworkId: request.listingArtworkId,
        changed,
        refusal: null,
      };
    }
    if (!request.dryRun) {
      await this.owner.query(
        `update shop_artwork set ${changed.map((n, i) => `${n} = $${i + 2}`).join(", ")} where id = $1`,
        [request.listingArtworkId, ...changed.map((n) => columns[n])],
      );
    }
    return {
      outcome: "applied",
      listingArtworkId: request.listingArtworkId,
      changed,
      refusal: null,
    };
  }
}

function refusal(code: "original_listing_missing" | "listing_missing"): PrintCatalogueApplyAnswer {
  return {
    outcome: "refused",
    listingArtworkId: null,
    changed: [],
    refusal: { code, message: code },
  };
}

describe.skipIf(!ownerUrl || !workerUrl)(
  "Zoho catalogue live sync, the flip (Postgres, worker_app)",
  { timeout: 120_000 },
  () => {
    const tag = randomUUID().slice(0, 8);
    let artistCode = "";
    const ids = {
      artistZoho: zid(1),
      originals: [zid(11), zid(12), zid(13), zid(14)],
      r1: zid(21),
      r2: zid(22),
      r3: zid(23),
      r4: zid(24),
      pNew: zid(31),
      pTwin: zid(32),
    };
    const shop = {
      party: randomUUID(),
      artist: randomUUID(),
      originals: [randomUUID(), randomUUID(), randomUUID(), randomUUID()],
    };
    const G = (n: number) => `LAX-PRT-${artistCode}-LIV-26-000${n}`;
    const mineRuns = new Set([ids.r1, ids.r2, ids.r3, ids.r4]);
    const mineProducts = new Set([ids.pNew, ids.pTwin]);
    let owner: pg.Pool;
    let ownerRegister: DrizzleArtworkRegisterRepository;
    const zoho = new FakeZohoCrm();
    let fakeShop: FakeShop;
    let day = 0;
    let snapshot: Map<string, Record<string, unknown>> | null = null;
    const recheck = { request: vi.fn(async () => {}) };

    /** The year suffix of a stock code issued now, by this file's clock. The clock moves on past
     * any live pass already recorded in the shared database (R3 below), and on a database kept
     * between runs this file's own earlier passes push it into a later year, so the year is read
     * off the clock, not assumed. */
    const issuedYear = () => String(new Date(T.getTime() + day * DAY).getUTCFullYear()).slice(-2);
    const stamp = (m: number) => new Date(T.getTime() + day * DAY + m * 60_000).toISOString();

    function runRow(id: string, original: string, extra: Record<string, unknown> = {}) {
      return {
        id,
        Name: `Run ${id.slice(-2)}`,
        Linked_Original_Artwork: { id: original },
        Run_Role: "Main",
        Edition_Type: "Numbered",
        Total_Edition_Quantity: 24,
        Collector_Allocation: 10,
        Artist_Allocation: 10,
        LAX_Allocation: 4,
        Print_Size: "A2",
        Print_Paper: "COT",
        Frames_Offered: ["UNF", "FRB"],
        Base_Price: 450,
        Modified_Time: stamp(0),
        ...extra,
      };
    }

    const reader: ZohoCatalogueMasterReader = {
      fetchPrintRun: async (id) => {
        const row = zoho.find("Print_Products", id);
        return row ? toCataloguePrintRun(row) : null;
      },
      fetchOriginal: async (id) => {
        const row = zoho.find("Products", id);
        return row ? toCatalogueOriginal(row, new Map()) : null;
      },
      async *printRunsModifiedSince() {
        const rows = zoho.records.Print_Products.filter((r) => mineRuns.has(r.id as string));
        yield rows
          .map((row) => snapshot?.get(row.id as string) ?? row)
          .map((row) => toCataloguePrintRun(row))
          .filter((run): run is CataloguePrintRun => run !== null);
      },
      async *originalsModifiedSince() {
        yield zoho.records.Products.filter((r) => mineProducts.has(r.id as string)).flatMap(
          (row) => toCatalogueOriginal(row, new Map()) ?? [],
        );
      },
      runsOfOriginal: async (original) =>
        zoho.records.Print_Products.filter(
          (row) => (row.Linked_Original_Artwork as { id: string } | undefined)?.id === original,
        ).flatMap((row) => toCatalogueSiblingRun(row) ?? []),
      probePrintProducts: async () => undefined,
    };

    function wire(allowlist: readonly string[] = []) {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const db = createDb(workerUrl);
      const register = new DrizzleArtworkRegisterRepository(db);
      const facts = createDrizzlePrintRunLaxFactsReader(db);
      const store = new DrizzleZohoCatalogueSyncStore(db);
      const holds = new DrizzleZohoCatalogueHoldStore(db);
      const now = () => new Date(T.getTime() + day * DAY);
      const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
      const live = new CatalogueLiveApply({
        zoho: new CrmCatalogueMigrationZoho(zoho),
        shop: fakeShop,
        lax: createDrizzleCatalogueMigrationLaxReader({
          db,
          register,
          sales: facts,
          orders: createDrizzleOrderFulfilmentFactsReader(db),
        }),
        listings: facts,
        register,
        holds,
        productLock: new DrizzleZohoListingLock(zohoListingLockPool(db)),
        recheck,
        log,
        now,
      });
      const service = new ZohoCatalogueSyncService({
        mode: "live",
        allowlist: new Set(allowlist),
        reader,
        register,
        shop: facts,
        registry: createStoredOrDerivedCodeRegistryReader(
          new DrizzleCodeRegistryStore(db),
          createDrizzleDerivedCodeRegistryReader(db),
        ),
        report: store,
        watermark: store,
        ledger: store,
        creditsRemaining: () => 40_000,
        creditFloor: creditFloorOf(50_000, 20),
        log,
        now,
        live,
        lock: new DrizzleZohoCatalogueRecordLock(zohoListingLockPool(db)),
        holds,
      });
      return { service, store, holds, register, db, facts, log };
    }

    /** A live nightly pass on its own day, and this file's results from it. */
    async function pass(allowlist: readonly string[] = []) {
      day += 1;
      const { service, store } = wire(allowlist);
      const result = await service.runNightly();
      if (!result.ran) throw new Error("pass did not run");
      const outcomes = (await store.listForRun(result.runId, 1_000)).filter(
        (o) => mineRuns.has(o.zohoRecordId) || mineProducts.has(o.zohoRecordId),
      );
      return Object.fromEntries(outcomes.map((o) => [o.zohoRecordId, o])) as Record<
        string,
        ZohoCatalogueOutcome
      >;
    }

    const liveWrites = (o: ZohoCatalogueOutcome | undefined) =>
      (o?.detail.live as { writes?: number } | undefined)?.writes;

    beforeAll(async () => {
      if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
      owner = new pg.Pool({ connectionString: ownerUrl });
      await applyApplicationRoleGrants(ownerUrl);
      ownerRegister = new DrizzleArtworkRegisterRepository(createDb(ownerUrl));
      // An artist code free in this shared database's registry, so the series is ours alone.
      const taken = new Set(
        (
          await owner.query<{ code: string }>("select code from artwork_code_registry_artist")
        ).rows.map((r) => r.code),
      );
      for (let i = 0; !artistCode; i += 1) {
        const n = (Number.parseInt(tag.slice(0, 4), 16) + i * 7) % 676;
        const candidate = `Z${String.fromCharCode(65 + Math.floor(n / 26))}${String.fromCharCode(65 + (n % 26))}`;
        const used = await owner.query("select 1 from artwork_register where artist_code = $1", [
          candidate,
        ]);
        if (!taken.has(candidate) && used.rowCount === 0) artistCode = candidate;
      }
      const artist = {
        zohoArtistId: ids.artistZoho,
        name: `Live Painter ${tag}`,
        code: artistCode,
      };
      // Originals 1, 3 and 4 are in the register; original 2 arrives later (a LAX-side change).
      for (const i of [0, 2, 3]) {
        const created = await ownerRegister.create(
          {
            zohoProductId: ids.originals[i] as string,
            stockCode: `LAX-ORI-${artistCode}-LIV-26-000${i + 1}`,
            kind: "original",
            sourceOriginalId: null,
            title: `Original ${i + 1}`,
            artist,
            medium: "Oil",
            dimensions: "60 x 80 cm",
            year: 2026,
            imageRefs: [],
            catalogueStatus: "Available",
          },
          "zoho",
          T,
        );
        if (!created.ok) throw new Error(created.reason);
      }
      // The registries: this artist, and the collection new originals are issued under.
      await new DrizzleCodeRegistryStore(createDb(ownerUrl)).add(
        {
          artists: [{ code: artistCode, zohoArtistId: ids.artistZoho, name: artist.name }],
          collections: [
            { artistCode, code: "LIV", name: "Live" },
            { artistCode, code: "NEW", name: "New" },
          ],
          makers: [],
        },
        "backfill",
        T,
      );

      await owner.query("insert into shop_party (id, display_name) values ($1, $2)", [
        shop.party,
        `Artist ${tag}`,
      ]);
      await owner.query("insert into shop_artist (id, party_id, slug) values ($1, $2, $3)", [
        shop.artist,
        shop.party,
        `live-artist-${tag}`,
      ]);
      for (const [i, id] of shop.originals.entries()) {
        await owner.query(
          `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key, zoho_product_id)
           values ($1, $2, $3, $4, false, $5, $6)`,
          [
            id,
            `live-o${i}-${tag}`,
            `Original ${i + 1}`,
            shop.artist,
            `live:${tag}:o${i}`,
            ids.originals[i],
          ],
        );
      }
      fakeShop = new FakeShop(owner, shop.artist, tag);

      zoho.seed("Print_Products", runRow(ids.r1, ids.originals[0] as string));
      zoho.seed("Print_Products", runRow(ids.r2, ids.originals[1] as string));
      zoho.seed("Products", {
        id: ids.pNew,
        Product_Name: "A new painting",
        Reference_Stock_Code: null,
        Artist: { id: ids.artistZoho, name: artist.name },
        Collection_Code: "NEW",
        Status: "Available",
        Modified_Time: stamp(0),
      });
    });

    afterAll(async () => {
      if (!owner) return;
      await owner.query("delete from shop_artwork where id = any($1)", [fakeShop?.created ?? []]);
      await owner.query("delete from shop_artwork where id = any($1)", [shop.originals]);
      await owner.query("delete from shop_artist where id = $1", [shop.artist]);
      await owner.query("delete from shop_party where id = $1", [shop.party]);
      await owner.query("delete from zoho_catalogue_hold where zoho_record_id = any($1)", [
        [...mineRuns, ...mineProducts],
      ]);
      await owner.end();
    });

    it("applies the first live pass: register row, listing, ledger and write-back; holds what it cannot; issues a stock code", async () => {
      const byId = await pass();

      // r1: a new main run of an original in the register.
      expect(byId[ids.r1]).toMatchObject({ mode: "live", outcome: "create" });
      const printRow = await ownerRegister.findByZohoProductId(ids.r1);
      expect(printRow).toMatchObject({ kind: "print", stockCode: G(1) });
      expect(fakeShop.created).toHaveLength(1);
      expect(zoho.find("Print_Products", ids.r1)).toMatchObject({
        Print_Group_ID: G(1),
        LAX_Run_Ref: `${G(1)}-A2-COT`,
        LAX_Sync_State: "Applied",
        LAX_Highest_Number_Allocated: 0,
      });
      expect(zoho.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G(1)}`)).toMatchObject({
        Total_Edition: 24,
        Print_Sold: 0,
      });

      // r2: its original is not in the register yet: held, nothing applied, Zoho says why.
      expect(byId[ids.r2]).toMatchObject({
        mode: "live",
        outcome: "hold",
        reason: "original_not_in_register",
      });
      expect(await ownerRegister.findByZohoProductId(ids.r2)).toBeNull();
      expect(zoho.find("Print_Products", ids.r2)).toMatchObject({ LAX_Sync_State: "Held" });
      expect(String(zoho.find("Print_Products", ids.r2)?.LAX_Sync_Issue)).toContain(
        "not in the LAX register",
      );
      const { holds } = wire();
      expect(await holds.openFor("Print_Products", ids.r2)).toMatchObject([
        { waitsFor: "original_in_register", scopeRef: ids.originals[1] },
      ]);

      // pNew: LAX issues its stock code (issue()); Zoho waits for the write-back.
      const issued = await ownerRegister.findByZohoProductId(ids.pNew);
      expect(issued?.stockCode).toBe(`LAX-ORI-${artistCode}-NEW-${issuedYear()}-0001`);
      expect(byId[ids.pNew]).toMatchObject({ outcome: "create", reason: "stock_code_issued" });
      const { rows: events } = await owner.query(
        `select event_type from domain_events where event_type = 'artwork_register.stock_code_assigned'
           and payload->>'zohoProductId' = $1`,
        [ids.pNew],
      );
      expect(events).toHaveLength(1);
      expect(zoho.find("Products", ids.pNew)).toMatchObject({ LAX_Sync_State: "Waiting for LAX" });
      expect(recheck.request).toHaveBeenCalledWith({
        waitsFor: ["original_in_register"],
        scopeRef: ids.pNew,
      });
    });

    it("changes nothing on a second full live pass (idempotent)", async () => {
      const writes = zoho.writes.length;
      const created = fakeShop.created.length;
      const byId = await pass();
      expect(zoho.writes.length).toBe(writes);
      expect(fakeShop.created.length).toBe(created);
      for (const id of [ids.r1, ids.r2, ids.pNew]) expect(liveWrites(byId[id])).toBe(0);
      expect(byId[ids.r1]?.outcome).toBe("unchanged");
    });

    it("shows Applied once the stock code is in Zoho, and never lets Zoho's replace a code LAX issued", async () => {
      const issued = await ownerRegister.findByZohoProductId(ids.pNew);
      const row = zoho.find("Products", ids.pNew) as Record<string, unknown>;
      // The artwork write-back (zoho_artwork_writeback) sends the code; Zoho's time moves.
      row.Reference_Stock_Code = issued?.stockCode;
      row.Modified_Time = stamp(5);
      await pass();
      expect(zoho.find("Products", ids.pNew)).toMatchObject({ LAX_Sync_State: "Applied" });

      // Someone types another code in Zoho: the conflict keeps only "Keep LAX's".
      await ownerRegister.recordStockCodeConflict({
        registerId: issued?.id as string,
        zohoStockCode: `LAX-ORI-${artistCode}-NEW-26-0099`,
        laxStockCode: issued?.stockCode as string,
        zohoModifiedAt: T,
        now: T,
      });
      expect(await ownerRegister.isStockCodeIssuedByLax(issued?.id as string)).toBe(true);
      const { rows } = await owner.query<{ id: string }>(
        "select id from artwork_register_conflict where register_id = $1 and status = 'open'",
        [issued?.id],
      );
      const resolved = await ownerRegister.resolveConflict({
        conflictId: rows[0]?.id as string,
        resolution: "accepted_zoho",
        resolvedBy: "staff:test",
        now: T,
      });
      expect(resolved).toEqual({ ok: false, reason: "code_issued_by_lax" });
    });

    it("clears a hold from a LAX-side change (the original arrives) without a Zoho edit", async () => {
      await ownerRegister.create(
        {
          zohoProductId: ids.originals[1] as string,
          stockCode: `LAX-ORI-${artistCode}-LIV-26-0002`,
          kind: "original",
          sourceOriginalId: null,
          title: "Original 2",
          artist: { zohoArtistId: ids.artistZoho, name: `Live Painter ${tag}`, code: artistCode },
          medium: "Oil",
          dimensions: null,
          year: 2026,
          imageRefs: [],
          catalogueStatus: "Available",
        },
        "zoho",
        T,
      );
      day += 1;
      const { service, holds } = wire();
      const result = await service.recheckWaiting({
        waitsFor: ["original_in_register"],
        scopeRef: ids.originals[1] ?? null,
      });
      expect(result.rechecked).toBeGreaterThanOrEqual(1);
      expect(await holds.openFor("Print_Products", ids.r2)).toEqual([]);
      const { rows } = await owner.query(
        "select closed_by from zoho_catalogue_hold where zoho_record_id = $1",
        [ids.r2],
      );
      expect(rows).toEqual([{ closed_by: "recheck_lax" }]);
      expect(zoho.find("Print_Products", ids.r2)).toMatchObject({
        Print_Group_ID: G(2),
        LAX_Sync_State: "Applied",
        LAX_Sync_Issue: null,
      });
    });

    it("never overwrites a Zoho edit made during a pass, and applies it on the next", async () => {
      const r1 = zoho.find("Print_Products", ids.r1) as Record<string, unknown>;
      // The pass read the record before staff saved a new price.
      snapshot = new Map([[ids.r1, { ...r1 }]]);
      r1.Base_Price = 500;
      r1.Modified_Time = stamp(30);
      await pass();
      expect(zoho.find("Print_Products", ids.r1)?.Base_Price).toBe(500);
      snapshot = null;
      const byId = await pass();
      expect(byId[ids.r1]).toMatchObject({ mode: "live", outcome: "update" });
      const { rows } = await owner.query(
        "select print_price_pence from shop_artwork where id = $1",
        [fakeShop.created[0]],
      );
      expect(rows).toEqual([{ print_price_pence: 50_000 }]);
    });

    it("never applies an older Zoho version over a newer one a notice applied during the pass (R5)", async () => {
      const r1 = zoho.find("Print_Products", ids.r1) as Record<string, unknown>;
      const listing = async () =>
        (await owner.query("select title from shop_artwork where id = $1", [fakeShop.created[0]]))
          .rows[0];
      const original = r1.Name;
      // The nightly reads its page (v1), then staff save the record again (v2) and its notice
      // applies v2 before the pass reaches the record.
      r1.Name = "Old name";
      r1.Modified_Time = stamp(31);
      snapshot = new Map([[ids.r1, { ...r1 }]]);
      r1.Name = "New name";
      r1.Modified_Time = stamp(32);
      const { service } = wire();
      await service.processPrintNotice({ recordId: ids.r1, eventKey: `n-${tag}-r5` });
      expect(await listing()).toEqual({ title: "New name" });

      const byId = await pass();
      expect(byId[ids.r1]).toMatchObject({
        mode: "live",
        outcome: "stale",
        reason: "newer_version_applied",
      });
      // LAX keeps the newer version, and Zoho still shows it applied.
      expect(await listing()).toEqual({ title: "New name" });
      expect(zoho.find("Print_Products", ids.r1)).toMatchObject({ LAX_Sync_State: "Applied" });
      snapshot = null;
      // The next pass reads the current version: in step, nothing to change.
      const next = await pass();
      expect(next[ids.r1]).toMatchObject({ mode: "live", outcome: "unchanged" });

      // Put the name back for the tests after this one.
      r1.Name = original;
      r1.Modified_Time = stamp(33);
      await pass();
      expect(await listing()).toEqual({ title: original });
    });

    it("leaves an edit to a run off the allow-list waiting, unapplied and not overwritten", async () => {
      const r1 = zoho.find("Print_Products", ids.r1) as Record<string, unknown>;
      r1.Name = "Renamed in Zoho";
      r1.Modified_Time = stamp(40);
      const writes = zoho.writes.length;
      const byId = await pass([ids.r2]);
      expect(byId[ids.r1]).toMatchObject({ mode: "dry_run", outcome: "update" });
      expect(zoho.writes.length).toBe(writes);
      expect(zoho.find("Print_Products", ids.r1)?.Name).toBe("Renamed in Zoho");
      const listing = async () =>
        (await owner.query("select title from shop_artwork where id = $1", [fakeShop.created[0]]))
          .rows[0];
      expect(await listing()).toEqual({ title: `Run ${ids.r1.slice(-2)}` });
      // Live for all: the edit waiting since the unfreeze is applied.
      const after = await pass();
      expect(after[ids.r1]).toMatchObject({ mode: "live", outcome: "update" });
      expect(await listing()).toEqual({ title: "Renamed in Zoho" });
    });

    it("applies an edit made off the allow-list on the first check after the list is cleared, not the nightly (R3)", async () => {
      const r1 = zoho.find("Print_Products", ids.r1) as Record<string, unknown>;
      const listing = async () =>
        (await owner.query("select title from shop_artwork where id = $1", [fakeShop.created[0]]))
          .rows[0];
      day += 1;
      // The database is shared (and kept between local runs): this file's clock moves past any
      // full live pass already recorded, so the newest one is the one this test runs.
      const { rows: latest } = await owner.query<{ at: Date | null }>(
        "select max(started_at) as at from zoho_catalogue_sync_run where kind = 'nightly' and mode = 'live'",
      );
      const latestAt = latest[0]?.at?.getTime() ?? 0;
      while (T.getTime() + day * DAY <= latestAt) day += 1;
      // The canary: checks run with only r2 on the list. The first one after the list changed is
      // a full pass; the ones after it are incremental.
      expect((await wire([ids.r2]).service.runIncremental()).ran).toBe(true);
      r1.Name = "Edited off the list";
      r1.Modified_Time = stamp(45);
      const canary = wire([ids.r2]);
      const during = await canary.service.runIncremental();
      if (!during.ran) throw new Error("check did not run");
      expect(during.runId.startsWith("incremental:live:")).toBe(true);
      expect(await listing()).not.toEqual({ title: "Edited off the list" });

      // Step 10: the list is cleared. The next 15-minute check is a full pass and applies it.
      const cleared = await wire([]).service.runIncremental();
      if (!cleared.ran) throw new Error("check did not run");
      expect(cleared.runId.startsWith("full:live:")).toBe(true);
      expect(await listing()).toEqual({ title: "Edited off the list" });
      expect(zoho.find("Print_Products", ids.r1)).toMatchObject({ LAX_Sync_State: "Applied" });
      // The check after it is incremental again.
      const after = await wire([]).service.runIncremental();
      if (!after.ran) throw new Error("check did not run");
      expect(after.runId.startsWith("incremental:live:")).toBe(true);
    });

    it("applies a record once when passes and notices run at the same time", async () => {
      zoho.seed("Print_Products", runRow(ids.r3, ids.originals[2] as string));
      zoho.seed("Products", {
        id: ids.pTwin,
        Product_Name: "Another new painting",
        Reference_Stock_Code: null,
        Artist: { id: ids.artistZoho, name: `Live Painter ${tag}` },
        Collection_Code: "NEW",
        Status: "Available",
        Modified_Time: stamp(50),
      });
      day += 1;
      const a = wire();
      const b = wire();
      const c = wire();
      await Promise.all([
        a.service.runNightly(),
        b.service.processPrintNotice({ recordId: ids.r3, eventKey: `n-${tag}-1` }),
        c.service.processPrintNotice({ recordId: ids.r3, eventKey: `n-${tag}-2` }),
        b.service.processOriginalNotice({ productId: ids.pTwin, eventKey: `n-${tag}-3` }),
        c.service.processOriginalNotice({ productId: ids.pTwin, eventKey: `n-${tag}-4` }),
      ]);
      // A record left busy is taken by the next pass.
      await pass();
      const creates = fakeShop.calls.filter(
        (call) => call.zohoRecordId === ids.r3 && call.listingArtworkId === null,
      );
      expect(creates).toHaveLength(1);
      const { rows: printRows } = await owner.query(
        "select stock_code from artwork_register where zoho_product_id = $1",
        [ids.r3],
      );
      expect(printRows).toEqual([{ stock_code: G(3) }]);
      expect(
        zoho.records.Edition_Ledgers.filter((l) => l.LAX_Mirror_Key === `group:${G(3)}`),
      ).toHaveLength(1);
      const { rows: issued } = await owner.query(
        "select stock_code from artwork_register where zoho_product_id = $1",
        [ids.pTwin],
      );
      expect(issued).toEqual([{ stock_code: `LAX-ORI-${artistCode}-NEW-${issuedYear()}-0002` }]);
    });

    it("finishes a pass that crashed mid-write on the next one, without a second intake", async () => {
      zoho.seed(
        "Print_Products",
        runRow(ids.r4, ids.originals[3] as string, { Modified_Time: stamp(60) }),
      );
      // The register row and the listing are made, then Zoho refuses the write-back.
      zoho.refuseNextWrite(ids.r4);
      const first = await pass();
      expect(first[ids.r4]).toMatchObject({ outcome: "skipped", reason: "apply_failed" });
      expect(await ownerRegister.findByZohoProductId(ids.r4)).toMatchObject({ stockCode: G(4) });
      expect(zoho.find("Print_Products", ids.r4)?.LAX_Run_Ref).toBeUndefined();

      const second = await pass();
      expect(second[ids.r4]).toMatchObject({ mode: "live" });
      expect(zoho.find("Print_Products", ids.r4)).toMatchObject({
        Print_Group_ID: G(4),
        LAX_Run_Ref: `${G(4)}-A2-COT`,
        LAX_Sync_State: "Applied",
      });
      expect(
        fakeShop.calls.filter((c) => c.zohoRecordId === ids.r4 && c.listingArtworkId === null),
      ).toHaveLength(1);
      const { rows } = await owner.query(
        "select count(*)::int as n from artwork_register where zoho_product_id = $1",
        [ids.r4],
      );
      expect(rows).toEqual([{ n: 1 }]);
    });

    it("copies Zoho's edits back into LAX on the revert after the flip, once", async () => {
      const r1 = zoho.find("Print_Products", ids.r1) as Record<string, unknown>;
      r1.Name = "Edited after the flip";
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const db = createDb(workerUrl);
      const copyBack = new CatalogueCopyBackService({
        zoho: {
          printRuns: async () =>
            (await new CrmCatalogueMigrationZoho(zoho).printRuns()).filter((r) =>
              mineRuns.has(r.id),
            ),
        },
        listings: createDrizzlePrintRunLaxFactsReader(db),
        register: new DrizzleArtworkRegisterRepository(db),
        shop: fakeShop,
        holds: new DrizzleZohoCatalogueHoldStore(db),
        report: new DrizzleZohoCatalogueMigrationStore(db),
        lock: new DrizzleZohoCutoverLock(zohoListingLockPool(db)),
        guard: async () => null,
        log: { info: vi.fn(), warn: vi.fn() },
      });
      const preview = await copyBack.dryRun();
      expect(preview.lines.copied).toBe(1);
      const applied = await copyBack.apply();
      expect(applied).toMatchObject({ status: "finished" });
      expect(applied.lines.copied).toBe(1);
      expect(fakeShop.calls.at(-1)).toMatchObject({
        reason: "reverted_from_zoho_master",
        createIfMissing: false,
      });
      const again = await copyBack.apply();
      expect(again.lines).toMatchObject({ copied: 0, in_step: 4 });
    });

    it("does not copy back a value the live sync would hold, though no hold was stored (R2)", async () => {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const r1 = zoho.find("Print_Products", ids.r1) as Record<string, unknown>;
      const listingId = fakeShop.created[0];
      const before = (
        await owner.query("select print_price_pence from shop_artwork where id = $1", [listingId])
      ).rows[0];
      // £10 in Zoho against a £400 floor, edited after the sync was turned off: never assessed.
      await owner.query("update shop_artwork set print_price_floor_pence = 40000 where id = $1", [
        listingId,
      ]);
      const basePrice = r1.Base_Price;
      r1.Base_Price = 10;
      const db = createDb(workerUrl);
      const holds = new DrizzleZohoCatalogueHoldStore(db);
      expect(await holds.openFor("Print_Products", ids.r1)).toEqual([]);
      const copyBack = new CatalogueCopyBackService({
        zoho: {
          printRuns: async () =>
            (await new CrmCatalogueMigrationZoho(zoho).printRuns()).filter((r) =>
              mineRuns.has(r.id),
            ),
        },
        listings: createDrizzlePrintRunLaxFactsReader(db),
        register: new DrizzleArtworkRegisterRepository(db),
        shop: fakeShop,
        holds,
        report: new DrizzleZohoCatalogueMigrationStore(db),
        lock: new DrizzleZohoCutoverLock(zohoListingLockPool(db)),
        guard: async () => null,
        log: { info: vi.fn(), warn: vi.fn() },
      });
      const calls = fakeShop.calls.length;
      try {
        const applied = await copyBack.apply();
        expect(applied.lines).toMatchObject({ copied: 0, held_not_copied: 1 });
        expect(fakeShop.calls.slice(calls).filter((c) => c.zohoRecordId === ids.r1)).toHaveLength(
          0,
        );
        const after = (
          await owner.query("select print_price_pence from shop_artwork where id = $1", [listingId])
        ).rows[0];
        expect(after).toEqual(before);
      } finally {
        r1.Base_Price = basePrice;
        await owner.query("update shop_artwork set print_price_floor_pence = null where id = $1", [
          listingId,
        ]);
      }
    });

    it("backfills the registry from issued codes, reports legacy codes, and adds nothing the second time", async () => {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const store = new DrizzleCodeRegistryStore(createDb(workerUrl));
      const rows = [
        {
          stockCode: `LAX-ORI-${artistCode}-LIV-26-0001`,
          artistZohoId: ids.artistZoho,
          artistName: "x",
        },
        {
          stockCode: `LAX-ORI-${artistCode}-BF${tag
            .slice(0, 1)
            .toUpperCase()
            .replace(/[^A-Z0-9]/, "Q")}-26-0001`,
          artistZohoId: ids.artistZoho,
          artistName: "x",
        },
        { stockCode: "LAX-ORI-LEGACY-AB-20-0001", artistZohoId: "legacy", artistName: "Legacy" },
      ];
      const first = await backfillCodeRegistry({ rows: async () => rows, store, apply: true });
      expect(first.added.collections).toBe(1);
      expect(first.problems.map((p) => p.problem)).toEqual(["artist_code_non_conforming"]);
      const second = await backfillCodeRegistry({ rows: async () => rows, store, apply: true });
      expect(second.added).toEqual({ artists: 0, collections: 0, makers: 0 });
    });
  },
);
