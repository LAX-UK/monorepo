import { randomInt, randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleZohoCatalogueSyncStore,
} from "@auction/persistence/repositories";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CatalogueOriginal, CataloguePrintRun } from "./catalogue-records.js";
import { ZohoCatalogueSyncService } from "./catalogue-sync-service.js";
import { creditFloorOf } from "./credit-floor.js";
import { createDrizzleDerivedCodeRegistryReader } from "./drizzle-derived-code-registry.reader.js";
import { createDrizzlePrintRunLaxFactsReader } from "./drizzle-print-run-lax-facts.reader.js";
import type { ZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/** A Zoho-like id, unique per test run (the database is shared by every integration file). */
const zid = (n: number) =>
  `${Date.now()}${String(randomInt(0, 1_000_000)).padStart(6, "0")}${String(n).padStart(4, "0")}`;

/**
 * The catalogue dry run against real Postgres, connected as `worker_app` exactly as the worker is,
 * with Zoho faked: seeded main and companion runs come out as create, update, hold and skip, the
 * stock codes LAX would issue are reported, the watermarks move, and nothing is written to the
 * register or to LAX Shop. Fails if a column grant the readers need is missing.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "Zoho catalogue sync dry run (Postgres, worker_app)",
  () => {
    const tag = randomUUID().slice(0, 8);
    // An artist code free in this shared database's registry, so the series is ours alone. Its
    // own letter, so no other file's code can match it, and chosen in beforeAll.
    let artistCode = "";
    const ids = {
      artistZoho: zid(1),
      originalZoho: zid(2),
      mainRun: zid(3),
      companionRun: zid(4),
      heldRun: zid(5),
      orphanRun: zid(6),
      newOriginal: zid(7),
      typedOriginal: zid(8),
      secondNew: zid(9),
    };
    const shop = {
      party: randomUUID(),
      artist: randomUUID(),
      original: randomUUID(),
      main: randomUUID(),
      companion: randomUUID(),
      edition: randomUUID(),
      order: randomUUID(),
      line: randomUUID(),
    };
    let originalCode = "";
    const T = new Date("2026-11-23T09:00:00.000Z");
    const at = (m: number) => new Date(T.getTime() + m * 60_000);
    let owner: pg.Pool;
    let originalRegisterId = "";
    let printRegisterId = "";

    beforeAll(async () => {
      if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
      owner = new pg.Pool({ connectionString: ownerUrl });
      await applyApplicationRoleGrants(ownerUrl);
      const taken = new Set(
        (
          await owner.query<{ code: string }>("select code from artwork_code_registry_artist")
        ).rows.map((r) => r.code),
      );
      for (let i = 0; !artistCode; i += 1) {
        const n = (Number.parseInt(tag.slice(0, 4), 16) + i * 7) % 676;
        const candidate = `X${String.fromCharCode(65 + Math.floor(n / 26))}${String.fromCharCode(65 + (n % 26))}`;
        const used = await owner.query("select 1 from artwork_register where artist_code = $1", [
          candidate,
        ]);
        if (!taken.has(candidate) && used.rowCount === 0) artistCode = candidate;
      }
      originalCode = `LAX-ORI-${artistCode}-GAC-26-0007`;
      const ownerDb = createDb(ownerUrl);
      const register = new DrizzleArtworkRegisterRepository(ownerDb);
      const artist = {
        zohoArtistId: ids.artistZoho,
        name: `Test Painter ${tag}`,
        code: artistCode,
      };
      const created = await register.create(
        {
          zohoProductId: ids.originalZoho,
          stockCode: originalCode,
          kind: "original",
          sourceOriginalId: null,
          title: "Quiet Harbour",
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
      originalRegisterId = created.entry.id;
      const print = await register.create(
        {
          zohoProductId: ids.mainRun,
          stockCode: `LAX-PRT-${artistCode}-GAC-26-0007`,
          kind: "print",
          sourceOriginalId: originalRegisterId,
          title: "Quiet Harbour (prints)",
          artist,
          medium: null,
          dimensions: null,
          year: 2026,
          imageRefs: [],
          catalogueStatus: null,
        },
        "system",
        T,
      );
      if (!print.ok) throw new Error(print.reason);
      printRegisterId = print.entry.id;

      await owner.query("insert into shop_party (id, display_name) values ($1, $2)", [
        shop.party,
        `Artist ${tag}`,
      ]);
      await owner.query("insert into shop_artist (id, party_id, slug) values ($1, $2, $3)", [
        shop.artist,
        shop.party,
        `catalogue-artist-${tag}`,
      ]);
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key, zoho_product_id)
       values ($1, $2, 'Quiet Harbour', $3, false, $4, $5)`,
        [shop.original, `quiet-${tag}`, shop.artist, `catalogue:${tag}:o`, ids.originalZoho],
      );
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer,
         alloc_artist, alloc_lax, print_size, print_paper, print_price_pence, print_price_floor_pence)
       values ($1, $2, 'Quiet Harbour (prints)', $3, true, $4, $5, 'limited', 'main', 'custom',
         24, 10, 10, 4, 'A2', 'COT', 45000, 30000)`,
        [shop.main, `quiet-prints-${tag}`, shop.artist, `catalogue:${tag}:m`, shop.original],
      );
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer,
         alloc_artist, alloc_lax, main_run_artwork_id, print_size, print_paper, print_price_pence)
       values ($1, $2, 'Quiet Harbour (A3)', $3, true, $4, $5, 'limited', 'companion', 'custom', 12,
         5, 5, 2, $6, 'A3', 'COT', 25000)`,
        [
          shop.companion,
          `quiet-a3-${tag}`,
          shop.artist,
          `catalogue:${tag}:c`,
          shop.original,
          shop.main,
        ],
      );
      // One print of the main run sold (paid, not released): the first sale and number 3, artist's.
      await owner.query(
        `insert into shop_edition (id, artwork_id, allocation, edition_number, stock_ref)
       values ($1, $2, 'artist', 3, 3)`,
        [shop.edition, shop.main],
      );
      await owner.query(
        `insert into shop_order (id, identity_subject_id, fulfilment, merchandise_subtotal_pence,
         fulfilment_surcharge_pence, total_pence, idempotency_key, status, paid_at)
       values ($1, $2, 'uk_insured_delivery', 45000, 0, 45000, $3, 'paid', $4)`,
        [shop.order, `subject-${tag}`, `order-${shop.order}`, at(-600)],
      );
      await owner.query(
        `insert into shop_order_line (id, order_id, edition_id, artwork_id, unit_price_pence,
         edition_number, print_label)
       values ($1, $2, $3, $4, 45000, 3, '3/24')`,
        [shop.line, shop.order, shop.edition, shop.main],
      );
    });

    afterAll(async () => {
      if (!owner) return;
      await owner.query("delete from shop_order_line where id = $1", [shop.line]);
      await owner.query("delete from shop_order where id = $1", [shop.order]);
      await owner.query("delete from shop_edition where id = $1", [shop.edition]);
      await owner.query("delete from shop_artwork where id in ($1, $2)", [
        shop.companion,
        shop.main,
      ]);
      await owner.query("delete from shop_artwork where id = $1", [shop.original]);
      await owner.query("delete from shop_artist where id = $1", [shop.artist]);
      await owner.query("delete from shop_party where id = $1", [shop.party]);
      await owner.query("delete from zoho_catalogue_sync_outcome where zoho_record_id = any($1)", [
        Object.values(ids),
      ]);
      await owner.query("delete from zoho_catalogue_sync_record where zoho_record_id = any($1)", [
        Object.values(ids),
      ]);
      await owner.end();
    });

    const run = (overrides: Partial<CataloguePrintRun>): CataloguePrintRun => ({
      id: ids.mainRun,
      modifiedAt: at(1),
      name: "Quiet Harbour (prints)",
      linkedOriginalArtwork: ids.originalZoho,
      runRole: "Main",
      mainPrintRun: null,
      editionType: "Numbered",
      totalEditionQuantity: 24,
      collectorAllocation: 10,
      artistAllocation: 10,
      laxAllocation: 4,
      openRatioCollector: null,
      openRatioArtist: null,
      openRatioLax: null,
      printSize: "A2",
      printPaper: "COT",
      framesOffered: ["UNF"],
      basePricePence: 45_000,
      printGroupId: `LAX-PRT-${artistCode}-GAC-26-0007`,
      runRef: null,
      ...overrides,
    });
    const product = (overrides: Partial<CatalogueOriginal>): CatalogueOriginal => ({
      id: ids.newOriginal,
      modifiedAt: at(2),
      title: "Evening Field",
      stockCode: null,
      collectionCode: "GAC",
      artist: { id: ids.artistZoho, name: `Test Painter ${tag}`, code1: artistCode, code2: null },
      medium: "Oil",
      dimensions: "50 x 50 cm",
      status: "Available",
      year: 2026,
      unitPrice: 900,
      ...overrides,
    });

    async function snapshot() {
      const result = await owner.query<{ snap: string }>(
        `select (select json_agg(r order by r.id) from artwork_register r where r.id in ($1, $2))::text
           || (select count(*) from artwork_register_event where register_id in ($1, $2))::text
           || (select json_agg(a order by a.id) from shop_artwork a where a.id in ($3, $4, $5))::text
           || (select count(*) from artwork_register where stock_code like $6)::text as snap`,
        [
          printRegisterId,
          originalRegisterId,
          shop.original,
          shop.main,
          shop.companion,
          `LAX-%-${artistCode}-%`,
        ],
      );
      return result.rows[0]?.snap;
    }

    it("reports create, update, hold and skip for seeded runs and originals, and writes nothing", async () => {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const db = createDb(workerUrl);
      const store = new DrizzleZohoCatalogueSyncStore(db);
      const runs = [
        // Main run in LAX: Zoho renamed it, so it would be updated.
        run({ name: "Quiet Harbour, prints", runRef: `LAX-PRT-${artistCode}-GAC-26-0007-A2-COT` }),
        // Companion in another size, its LAX_Run_Ref not written yet: a first import.
        run({
          id: ids.companionRun,
          modifiedAt: at(3),
          runRole: "Companion",
          mainPrintRun: ids.mainRun,
          printSize: "A3",
          printGroupId: null,
          totalEditionQuantity: 12,
          collectorAllocation: 5,
          artistAllocation: 5,
          laxAllocation: 2,
        }),
        // A second companion whose allocations do not add up to its size: held.
        run({
          id: ids.heldRun,
          modifiedAt: at(4),
          runRole: "Companion",
          mainPrintRun: ids.mainRun,
          printSize: "A1",
          printGroupId: null,
          totalEditionQuantity: 12,
          collectorAllocation: 5,
          artistAllocation: 5,
          laxAllocation: 5,
        }),
        // No readable modified time: left out.
        run({ id: ids.orphanRun, modifiedAt: null }),
      ];
      const siblings = [
        { id: ids.mainRun, runRole: "Main", printSize: "A2", printPaper: "COT" },
        { id: ids.companionRun, runRole: "Companion", printSize: "A3", printPaper: "COT" },
        { id: ids.heldRun, runRole: "Companion", printSize: "A1", printPaper: "COT" },
      ];
      const originals = [
        product({}),
        product({ id: ids.secondNew, title: "Morning Field", modifiedAt: at(2) }),
        product({
          id: ids.typedOriginal,
          stockCode: `LAX-ORI-${artistCode}-GAC-26-0042`,
          modifiedAt: at(3),
        }),
      ];
      const reader: ZohoCatalogueMasterReader = {
        fetchPrintRun: async (id) => runs.find((r) => r.id === id) ?? null,
        fetchOriginal: async (id) => originals.find((p) => p.id === id) ?? null,
        async *printRunsModifiedSince() {
          yield runs;
        },
        async *originalsModifiedSince() {
          yield originals;
        },
        runsOfOriginal: async () => siblings,
        probePrintProducts: async () => undefined,
      };
      const service = new ZohoCatalogueSyncService({
        mode: "dry_run",
        allowlist: new Set([ids.mainRun]),
        reader,
        register: new DrizzleArtworkRegisterRepository(db),
        shop: createDrizzlePrintRunLaxFactsReader(db),
        registry: createDrizzleDerivedCodeRegistryReader(db),
        report: store,
        watermark: store,
        ledger: store,
        creditsRemaining: () => 40_000,
        creditFloor: creditFloorOf(50_000, 20),
        log: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
        now: () => new Date("2026-11-23T10:00:00.000Z"),
      });

      const before = await snapshot();
      const result = await service.runNightly();
      expect(result).toMatchObject({ ran: true, status: "finished" });
      if (!result.ran) return;
      const outcomes = await store.listForRun(result.runId, 100);
      const mine = outcomes.filter((o) => Object.values(ids).includes(o.zohoRecordId));
      const byId = Object.fromEntries(mine.map((o) => [o.zohoRecordId, o]));

      expect(byId[ids.mainRun]).toMatchObject({
        outcome: "update",
        code: `LAX-PRT-${artistCode}-GAC-26-0007-A2-COT`,
        detail: expect.objectContaining({
          allowlisted: true,
          changes: { Name: { from: "Quiet Harbour (prints)", to: "Quiet Harbour, prints" } },
          sold: { COL: 0, ART: 1, LAX: 0 },
        }),
      });
      expect(byId[ids.companionRun]).toMatchObject({
        outcome: "create",
        code: `LAX-PRT-${artistCode}-GAC-26-0007-A3-COT`,
        detail: expect.objectContaining({
          wouldIssue: expect.objectContaining({
            ledgerKey: `run:LAX-PRT-${artistCode}-GAC-26-0007-A3-COT`,
            listing: "link_existing",
          }),
        }),
      });
      expect(byId[ids.heldRun]).toMatchObject({
        outcome: "hold",
        reason: "allocations_do_not_add_up",
      });
      expect(byId[ids.heldRun]?.holds[0]).toMatchObject({ field: "Total_Edition_Quantity" });
      expect(byId[ids.orphanRun]).toMatchObject({
        outcome: "skipped",
        reason: "invalid_modified_time",
      });
      // Originals: the codes LAX would issue after the highest already issued (0007), one each.
      expect([byId[ids.newOriginal]?.code, byId[ids.secondNew]?.code].sort()).toEqual([
        `LAX-ORI-${artistCode}-GAC-26-0008`,
        `LAX-ORI-${artistCode}-GAC-26-0009`,
      ]);
      expect(byId[ids.newOriginal]).toMatchObject({
        outcome: "create",
        reason: "would_issue_stock_code",
      });
      expect(byId[ids.typedOriginal]).toMatchObject({
        outcome: "hold",
        reason: "stock_code_typed",
      });

      // Last check reads the pass back.
      const latest = await store.latestRun("nightly");
      expect(latest?.runId).toBe(result.runId);
      expect(latest?.status).toBe("finished");
      expect(latest?.byOutcome.Print_Products.hold).toBeGreaterThanOrEqual(1);
      expect(latest?.wouldIssue.map((w) => w.code)).toEqual(
        expect.arrayContaining([`LAX-ORI-${artistCode}-GAC-26-0008`]),
      );

      // The watermarks moved to the newest time read, per module.
      expect((await store.get("Print_Products", "dry_run"))?.getTime()).toBeGreaterThanOrEqual(
        at(4).getTime(),
      );
      expect((await store.get("Products", "dry_run"))?.getTime()).toBeGreaterThanOrEqual(
        at(3).getTime(),
      );

      // Nothing in the register or LAX Shop changed.
      expect(await snapshot()).toBe(before);
    });

    it("as worker_app, deletes only results and passes past retention, never watermarks or the ledger", async () => {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const worker = new pg.Client({ connectionString: workerUrl });
      await worker.connect();
      try {
        const result = await worker.query<{ table: string; del: boolean; ins: boolean }>(
          `select t as table,
                  has_table_privilege(current_user, 'public.' || t, 'DELETE') as del,
                  has_table_privilege(current_user, 'public.' || t, 'INSERT') as ins
             from unnest($1::text[]) as t order by t`,
          [
            [
              "zoho_catalogue_sync_outcome",
              "zoho_catalogue_sync_record",
              "zoho_catalogue_sync_run",
              "zoho_catalogue_sync_state",
            ],
          ],
        );
        expect(result.rows).toEqual([
          { table: "zoho_catalogue_sync_outcome", del: true, ins: true },
          { table: "zoho_catalogue_sync_record", del: false, ins: true },
          { table: "zoho_catalogue_sync_run", del: true, ins: true },
          { table: "zoho_catalogue_sync_state", del: false, ins: true },
        ]);
      } finally {
        await worker.end();
      }
    });
  },
);
