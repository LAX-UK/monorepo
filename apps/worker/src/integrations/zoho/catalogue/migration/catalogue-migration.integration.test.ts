import { randomInt, randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleDomainEventDeliveryRepository,
  DrizzleZohoCatalogueMigrationStore,
  DrizzleZohoCutoverLock,
  DrizzleZohoCutoverWorkerModes,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import { GROUP_MIRROR_EVENT_TYPES, GROUP_MIRROR_SKIP } from "@auction/types";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDrizzleOrderFulfilmentFactsReader } from "../../fulfilment/drizzle-order-fulfilment-facts.reader.js";
import { createDrizzlePrintGroupFactsReader } from "../../fulfilment/drizzle-print-group-facts.reader.js";
import { PrintGroupMirror } from "../../fulfilment/print-group-mirror.js";
import { CrmZohoPrintModules } from "../../fulfilment/zoho-print-modules.js";
import { createDrizzlePrintRunLaxFactsReader } from "../drizzle-print-run-lax-facts.reader.js";
import { CatalogueMigrationService } from "./catalogue-migration-service.js";
import { CatalogueRevertService } from "./catalogue-revert-service.js";
import { CrmCatalogueMigrationZoho } from "./crm-catalogue-migration-zoho.js";
import { cutoverGuard } from "./cutover-guard.js";
import { createDrizzleCatalogueMigrationLaxReader } from "./drizzle-migration-lax-reader.js";
import { FakeZohoCrm } from "./fake-zoho-crm.fixture.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/** A Zoho-like id, unique per test run (the database is shared by every integration file). */
const zid = (n: number) =>
  `${Date.now()}${String(randomInt(0, 1_000_000)).padStart(6, "0")}${String(n).padStart(4, "0")}`;

/**
 * The catalogue migration and its revert against real Postgres, connected as `worker_app` as the
 * scripts are, with Zoho faked at the CRM client (COQL reads, keyed writes). Seeded: a numbered
 * main run with a sale, an open main run whose Zoho plan holds edition-row counts, its companion in
 * another size, and a main run Zoho has never seen. Fails if a grant the scripts need is missing.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "Zoho catalogue migration and revert (Postgres, worker_app)",
  () => {
    const tag = randomUUID().slice(0, 8);
    // Chosen in beforeAll: free in this shared database's registry, so the series is ours alone.
    let artistCode = "";
    const G = (n: number) => `LAX-PRT-${artistCode}-MIG-26-000${n}`;
    const ids = {
      artistZoho: zid(1),
      originals: [zid(11), zid(12), zid(13)],
      p1: zid(21),
      p2: zid(22),
    };
    const shop = {
      party: randomUUID(),
      artist: randomUUID(),
      originals: [randomUUID(), randomUUID(), randomUUID()],
      numbered: randomUUID(),
      open: randomUUID(),
      companion: randomUUID(),
      fresh: randomUUID(),
      option: randomUUID(),
      soldEdition: randomUUID(),
      openEditions: [randomUUID(), randomUUID(), randomUUID(), randomUUID()],
      order: randomUUID(),
      line: randomUUID(),
    };
    const mine = new Set<string>([shop.numbered, shop.open, shop.companion, shop.fresh]);
    const consumer = `catalogue_migration_test_${tag}`;
    const T = new Date("2026-11-23T09:00:00.000Z");
    let owner: pg.Pool;
    const registerIds: string[] = [];
    const zoho = new FakeZohoCrm();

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
        const candidate = `Q${String.fromCharCode(65 + Math.floor(n / 26))}${String.fromCharCode(65 + (n % 26))}`;
        const used = await owner.query("select 1 from artwork_register where artist_code = $1", [
          candidate,
        ]);
        if (!taken.has(candidate) && used.rowCount === 0) artistCode = candidate;
      }
      const register = new DrizzleArtworkRegisterRepository(createDb(ownerUrl));
      const artist = {
        zohoArtistId: ids.artistZoho,
        name: `Migration Painter ${tag}`,
        code: artistCode,
      };
      for (const [i, zohoProductId] of ids.originals.entries()) {
        const created = await register.create(
          {
            zohoProductId,
            stockCode: `LAX-ORI-${artistCode}-MIG-26-000${i + 1}`,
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
        registerIds.push(created.entry.id);
      }
      // The old mirror made register rows for the two runs Zoho already has.
      for (const [i, zohoProductId] of [ids.p1, ids.p2].entries()) {
        const print = await register.create(
          {
            zohoProductId,
            stockCode: G(i + 1),
            kind: "print",
            sourceOriginalId: registerIds[i] as string,
            title: `Original ${i + 1} (prints)`,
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
        registerIds.push(print.entry.id);
      }

      await owner.query("insert into shop_party (id, display_name) values ($1, $2)", [
        shop.party,
        `Artist ${tag}`,
      ]);
      await owner.query("insert into shop_artist (id, party_id, slug) values ($1, $2, $3)", [
        shop.artist,
        shop.party,
        `migration-artist-${tag}`,
      ]);
      for (const [i, id] of shop.originals.entries()) {
        await owner.query(
          `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key, zoho_product_id)
           values ($1, $2, $3, $4, false, $5, $6)`,
          [
            id,
            `mig-o${i}-${tag}`,
            `Original ${i + 1}`,
            shop.artist,
            `mig:${tag}:o${i}`,
            ids.originals[i],
          ],
        );
      }
      const listing = async (
        id: string,
        key: string,
        title: string,
        sql: string,
        values: unknown[],
      ) =>
        owner.query(
          `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key, ${sql})`,
          [id, `mig-${key}-${tag}`, title, shop.artist, `mig:${tag}:${key}`, ...values],
        );
      await listing(
        shop.numbered,
        "n",
        "Original 1 (prints)",
        `source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer, alloc_artist,
         alloc_lax, print_size, print_paper, print_price_pence, print_price_floor_pence, proofs_kept_ap)
         values ($1, $2, $3, $4, true, $5, $6, 'limited', 'main', 'custom', 24, 10, 10, 4, 'A2', 'COT', 45000, 30000, 2`,
        [shop.originals[0]],
      );
      await listing(
        shop.open,
        "op",
        "Original 2 (prints)",
        `source_original_artwork_id, run_kind, run_role, open_default_artist_pct,
         open_ratio_buyer, open_ratio_artist, open_ratio_lax, print_size, print_paper, print_price_pence)
         values ($1, $2, $3, $4, true, $5, $6, 'open', 'main', 70, 0, 70, 30, 'A2', 'Hahnemühle', 9000`,
        [shop.originals[1]],
      );
      await listing(
        shop.companion,
        "c",
        "Original 2 (A3)",
        `source_original_artwork_id, run_kind, run_role, open_ratio_buyer, open_ratio_artist,
         open_ratio_lax, main_run_artwork_id, print_size, print_paper, print_price_pence)
         values ($1, $2, $3, $4, true, $5, $6, 'open', 'companion', 10, 10, 4, $7, 'A3 (29.7 x 42 cm)', 'COT', 6000`,
        [shop.originals[1], shop.open],
      );
      await listing(
        shop.fresh,
        "f",
        "Original 3 (prints)",
        `source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer, alloc_artist,
         alloc_lax, print_size, print_paper, print_price_pence)
         values ($1, $2, $3, $4, true, $5, $6, 'limited', 'main', 'custom', 12, 5, 5, 2, 'A3', 'BAR', 30000`,
        [shop.originals[2]],
      );
      // The numbered run sells unframed or in black wood.
      await owner.query(
        `insert into shop_framing_option (id, code, name, frame, mount, glazing, hanging,
           lead_time_min_days, lead_time_max_days, status)
         values ($1, $2, 'Gallery black', 'black_wood', 'window_conservation', 'uv_acrylic',
           'd_rings_cord', 10, 15, 'active')`,
        [shop.option, `mig-black-${tag}`],
      );
      await owner.query(
        "insert into shop_framing_edition_offer (option_id, artwork_id) values ($1, $2)",
        [shop.option, shop.numbered],
      );
      await owner.query(
        "insert into shop_edition_framing (artwork_id, mode) values ($1, 'unframed_or_framed')",
        [shop.numbered],
      );
      // The open run's prints: three the artist's, one LAX's (the old mirror counted these).
      for (const [i, id] of shop.openEditions.entries()) {
        await owner.query(
          "insert into shop_edition (id, artwork_id, allocation, stock_ref) values ($1, $2, $3, $4)",
          [id, shop.open, i < 3 ? "artist" : "lax", i + 1],
        );
      }
      // One print of the numbered run sold (paid, not released): number 3, the artist's.
      await owner.query(
        `insert into shop_edition (id, artwork_id, allocation, edition_number, stock_ref)
         values ($1, $2, 'artist', 3, 3)`,
        [shop.soldEdition, shop.numbered],
      );
      await owner.query(
        `insert into shop_order (id, identity_subject_id, fulfilment, merchandise_subtotal_pence,
           fulfilment_surcharge_pence, total_pence, idempotency_key, status, paid_at)
         values ($1, $2, 'uk_insured_delivery', 45000, 0, 45000, $3, 'paid', $4)`,
        [shop.order, `subject-${tag}`, `order-${shop.order}`, new Date("2026-03-01T23:30:00Z")],
      );
      await owner.query(
        `insert into shop_order_line (id, order_id, edition_id, artwork_id, unit_price_pence,
           edition_number, print_label)
         values ($1, $2, $3, $4, 45000, 3, '3/24')`,
        [shop.line, shop.order, shop.soldEdition, shop.numbered],
      );

      // Zoho as the pre-design mirror left it: the two main groups, no new fields, and the open
      // run's plan holding its edition-row counts (4 prints: 0 / 3 / 1).
      zoho.seed("Print_Products", {
        id: ids.p1,
        Name: "Original 1 (prints)",
        Print_Group_ID: G(1),
        Edition_Type: "Numbered",
        Total_Edition_Quantity: 24,
        Collector_Allocation: 10,
        Artist_Allocation: 10,
        LAX_Allocation: 4,
        Linked_Original_Artwork: { id: ids.originals[0] },
      });
      zoho.seed("Edition_Ledgers", {
        LAX_Mirror_Key: `group:${G(1)}`,
        Linked_Print_Product_Group: { id: ids.p1 },
        Total_Edition: 24,
      });
      zoho.seed("Print_Products", {
        id: ids.p2,
        Name: "Original 2 (prints)",
        Print_Group_ID: G(2),
        Edition_Type: "Open",
        Total_Edition_Quantity: 4,
        Collector_Allocation: 0,
        Artist_Allocation: 3,
        LAX_Allocation: 1,
        Linked_Original_Artwork: { id: ids.originals[1] },
      });
      zoho.seed("Edition_Ledgers", {
        LAX_Mirror_Key: `group:${G(2)}`,
        Linked_Print_Product_Group: { id: ids.p2 },
        Total_Edition: 4,
      });
    });

    afterAll(async () => {
      if (!owner) return;
      await owner.query("delete from shop_order_line where id = $1", [shop.line]);
      await owner.query("delete from shop_order where id = $1", [shop.order]);
      await owner.query("delete from shop_edition where id = any($1)", [
        [shop.soldEdition, ...shop.openEditions],
      ]);
      await owner.query("delete from shop_framing_edition_offer where option_id = $1", [
        shop.option,
      ]);
      await owner.query("delete from shop_edition_framing where artwork_id = $1", [shop.numbered]);
      await owner.query("delete from shop_framing_option where id = $1", [shop.option]);
      await owner.query("delete from shop_artwork where id = $1", [shop.companion]);
      await owner.query("delete from shop_artwork where id = any($1)", [
        [shop.numbered, shop.open, shop.fresh],
      ]);
      await owner.query("delete from shop_artwork where id = any($1)", [shop.originals]);
      await owner.query("delete from shop_artist where id = $1", [shop.artist]);
      await owner.query("delete from shop_party where id = $1", [shop.party]);
      await owner.query(
        "delete from zoho_catalogue_migration_outcome where lax_artwork_id = any($1)",
        [[...mine]],
      );
      await owner.query(
        "delete from zoho_catalogue_migration_journal where lax_artwork_id = any($1)",
        [[...mine]],
      );
      await owner.query("delete from zoho_catalogue_cutover_worker where instance_id = $1", [
        instanceId,
      ]);
      await owner.query("delete from domain_event_delivery where consumer = $1", [consumer]);
      await owner.end();
    });

    /** This file's stand-in for the running worker, reporting its modes as worker_app does. */
    const instanceId = `catalogue-migration-test:${tag}`;
    async function workerReports(groupMode: "shadow" | "live") {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const db = createDb(workerUrl);
      const now = new Date();
      await new DrizzleZohoCutoverWorkerModes(db).report({
        instanceId,
        fulfilmentMode: "live",
        groupMode,
        catalogueMode: "off",
        startedAt: now,
        seenAt: now,
      });
    }

    /** The scripts' wiring, as worker_app, scoped to this file's listings and its own consumer. */
    function wire() {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      const db = createDb(workerUrl);
      const register = new DrizzleArtworkRegisterRepository(db);
      const reader = createDrizzleCatalogueMigrationLaxReader({
        db,
        register,
        sales: createDrizzlePrintRunLaxFactsReader(db),
        orders: createDrizzleOrderFulfilmentFactsReader(db),
      });
      const lax = {
        runs: async () => (await reader.runs()).filter((run) => mine.has(run.artworkId)),
        soldSkus: reader.soldSkus,
      };
      const repo = new DrizzleDomainEventDeliveryRepository(db);
      const deliveries = {
        closeOpenForEventTypes: (input: Parameters<typeof repo.closeOpenForEventTypes>[0]) =>
          repo.closeOpenForEventTypes({ ...input, consumer }),
        countOpenForEventTypes: (input: Parameters<typeof repo.countOpenForEventTypes>[0]) =>
          repo.countOpenForEventTypes({ ...input, consumer }),
      };
      const report = new DrizzleZohoCatalogueMigrationStore(db);
      const log = { info: vi.fn(), warn: vi.fn() };
      // The real lock and the real reports, read only for this file's worker (the database is shared).
      const lock = new DrizzleZohoCutoverLock(zohoListingLockPool(db));
      const modes = new DrizzleZohoCutoverWorkerModes(db);
      const guard = cutoverGuard(
        {
          seenSince: async (since) =>
            (await modes.seenSince(since)).filter((w) => w.instanceId === instanceId),
        },
        () => new Date(),
      );
      const migration = new CatalogueMigrationService({
        lax,
        zoho: new CrmCatalogueMigrationZoho(zoho),
        register,
        report,
        deliveries,
        lock,
        guard,
        log,
      });
      const fields = { collectorShare: true };
      const revert = new CatalogueRevertService({
        report,
        lock,
        guard,
        zoho: new CrmCatalogueMigrationZoho(zoho),
        lax,
        groups: new PrintGroupMirror({
          facts: createDrizzlePrintGroupFactsReader(db),
          register,
          zoho: new CrmZohoPrintModules(zoho, fields),
          mode: "live",
          fields,
          now: () => new Date(),
          log,
        }),
        log,
      });
      return { db, migration, revert, report, lock };
    }

    async function seedDeliveries(statuses: string[]): Promise<number[]> {
      const deliveryIds: number[] = [];
      for (const [i, status] of statuses.entries()) {
        const event = await owner.query<{ id: string }>(
          `insert into domain_events (aggregate_type, aggregate_id, event_type, payload, producer)
           values ('shop_artwork', $1, $2, '{}'::jsonb, 'shop-api') returning id`,
          [
            shop.numbered,
            i === statuses.length - 1 ? "shop.order.paid" : GROUP_MIRROR_EVENT_TYPES[i % 2],
          ],
        );
        const delivery = await owner.query<{ id: string }>(
          "insert into domain_event_delivery (consumer, event_id, status) values ($1, $2, $3) returning id",
          [consumer, event.rows[0]?.id, status],
        );
        deliveryIds.push(Number(delivery.rows[0]?.id));
      }
      return deliveryIds;
    }

    async function snapshot() {
      const result = await owner.query<{ snap: string }>(
        `select (select json_agg(r order by r.id) from artwork_register r where r.id = any($1))::text
           || (select count(*) from artwork_register where stock_code like $2)::text
           || (select json_agg(a order by a.id) from shop_artwork a where a.id = any($3))::text as snap`,
        [registerIds, `LAX-%-${artistCode}-%`, [...mine]],
      );
      return result.rows[0]?.snap;
    }

    let dryRunId = "";

    it("dry run: classifies the seeded runs from LAX's tables, records the report, writes nothing", async () => {
      const { migration, report } = wire();
      const before = await snapshot();
      const summary = await migration.dryRun();
      dryRunId = summary.runId;
      expect(zoho.writes).toEqual([]);
      expect(await snapshot()).toBe(before);

      const rows = (await report.outcomesOf(summary.runId)).filter(
        (r) => r.laxArtworkId && mine.has(r.laxArtworkId) && r.subject.startsWith("run:"),
      );
      const classOf = (id: string) => rows.find((r) => r.laxArtworkId === id)?.class;
      expect(classOf(shop.numbered)).toBe("matched_fill");
      expect(classOf(shop.open)).toBe("matched_open_convert");
      expect(classOf(shop.companion)).toBe("lax_only");
      expect(classOf(shop.fresh)).toBe("lax_only");
      const numbered = rows.find((r) => r.laxArtworkId === shop.numbered);
      expect(numbered?.detail.printRunWrite).toMatchObject({
        Print_Size: "A2",
        Print_Paper: "COT",
        Frames_Offered: ["UNF", "FRB"],
        Base_Price: 450,
        Proofs_AP: 2,
        LAX_First_Sale: "2026-03-01",
        LAX_Highest_Number_Allocated: 3,
        LAX_Allocated_ART: 1,
        LAX_Price_Floor: 300,
      });
      // Free-text size and paper are read as their codes: "A3 (29.7 x 42 cm)", "Hahnemühle".
      expect(rows.find((r) => r.laxArtworkId === shop.companion)?.code).toBe(`${G(2)}-A3-COT`);
      expect(rows.find((r) => r.laxArtworkId === shop.open)?.code).toBe(`${G(2)}-A2-HAH`);
      // The sold print has no Print_SKUs record yet.
      const missing = (await report.outcomesOf(summary.runId)).find(
        (r) => r.finding === "sku_missing_in_zoho" && r.laxArtworkId === shop.numbered,
      );
      expect(missing?.code).toBe(`${G(1)}-A2-COT-UNF-ART`);
    });

    it("closes only the consumer's open group deliveries, and only as superseded", async () => {
      const deliveryIds = await seedDeliveries([
        "pending",
        "retryable",
        "dead_lettered",
        "processing",
        "succeeded",
        "pending",
      ]);
      const repo = new DrizzleDomainEventDeliveryRepository(createDb(workerUrl as string));
      const filter = { consumer, eventTypes: GROUP_MIRROR_EVENT_TYPES };
      expect(await repo.countOpenForEventTypes(filter)).toBe(3);
      expect(
        await repo.closeOpenForEventTypes({
          ...filter,
          reason: GROUP_MIRROR_SKIP.supersededByZohoMaster,
          limit: 2,
        }),
      ).toBe(2);
      expect(await repo.countOpenForEventTypes(filter)).toBe(1);
      const rows = await owner.query<{ id: string; status: string; last_error: string | null }>(
        "select id, status, last_error from domain_event_delivery where id = any($1) order by id",
        [deliveryIds],
      );
      expect(rows.rows.map((r) => [r.status, r.last_error])).toEqual([
        ["skipped", GROUP_MIRROR_SKIP.supersededByZohoMaster],
        ["skipped", GROUP_MIRROR_SKIP.supersededByZohoMaster],
        ["dead_lettered", null],
        ["processing", null],
        ["succeeded", null],
        // An order event is the order mirror's, not superseded.
        ["pending", null],
      ]);
    });

    it("applies once, links the new run in the register, and a second apply writes nothing", async () => {
      expect(dryRunId).not.toBe("");
      const { migration, report, lock } = wire();
      // No running worker has reported: refused, nothing written.
      const unproven = await migration.apply();
      expect(unproven.status).toBe("refused");
      expect(unproven.refusal).toMatch(/No running worker has reported/);
      await workerReports("live");
      expect((await migration.apply()).refusal).toMatch(/not in the cut-over's shadow/);
      // Another apply holds the cut-over lock: refused without planning anything.
      const blocked = await lock.tryWithLock(() => migration.apply());
      expect(blocked).toMatchObject({ acquired: true, value: { status: "refused" } });
      expect(blocked.acquired && blocked.value.refusal).toMatch(/Another apply or revert apply/);
      expect(zoho.writes).toEqual([]);

      await workerReports("shadow");
      const summary = await migration.apply();
      expect(summary.status).toBe("finished");
      expect(summary.applied?.errors).toBe(0);
      expect(summary.applied?.supersededDeliveriesClosed).toBe(1);

      expect(zoho.find("Print_Products", ids.p2)).toMatchObject({
        Total_Edition_Quantity: null,
        Collector_Allocation: null,
        Artist_Allocation: null,
        LAX_Allocation: null,
        Open_Ratio_Collector: 0,
        Open_Ratio_Artist: 70,
        Open_Ratio_LAX: 30,
        Print_Paper: "HAH",
      });
      const companion = zoho.findBy("Print_Products", "LAX_Run_Ref", `${G(2)}-A3-COT`);
      expect(companion).toMatchObject({ Run_Role: "Companion", Main_Print_Run: { id: ids.p2 } });
      const fresh = zoho.findBy("Print_Products", "Print_Group_ID", G(3));
      expect(fresh).toMatchObject({ Run_Role: "Main", Print_Size: "A3", Print_Paper: "BAR" });
      const linked = await owner.query<{ zoho_product_id: string; source_original_id: string }>(
        "select zoho_product_id, source_original_id from artwork_register where stock_code = $1",
        [G(3)],
      );
      expect(linked.rows).toEqual([
        { zoho_product_id: fresh?.id, source_original_id: registerIds[2] },
      ]);
      registerIds.push(
        (
          await owner.query<{ id: string }>(
            "select id from artwork_register where stock_code = $1",
            [G(3)],
          )
        ).rows[0]?.id as string,
      );
      const stored = (await report.outcomesOf(summary.runId)).find(
        (r) => r.laxArtworkId === shop.open,
      );
      expect(stored?.detail.applied).toMatchObject({
        printRunBefore: { Total_Edition_Quantity: 4, Artist_Allocation: 3 },
      });
      // Every write was journalled, with Zoho's value before it, and settled as written.
      const journal = await owner.query<{ field: string; before_value: unknown; state: string }>(
        `select field, before_value, state from zoho_catalogue_migration_journal
          where run_id = $1 and lax_artwork_id = $2 and target_kind = 'print_run' order by field`,
        [summary.runId, shop.open],
      );
      expect(journal.rows).toEqual(
        expect.arrayContaining([
          { field: "Total_Edition_Quantity", before_value: { value: 4 }, state: "written" },
          { field: "Artist_Allocation", before_value: { value: 3 }, state: "written" },
        ]),
      );

      const written = zoho.writes.length;
      const registerBefore = await snapshot();
      const verify = await migration.dryRun();
      const mineRows = (await report.outcomesOf(verify.runId)).filter(
        (r) => r.laxArtworkId && mine.has(r.laxArtworkId) && r.subject.startsWith("run:"),
      );
      expect(mineRows.map((r) => r.class)).toEqual(["matched", "matched", "matched", "matched"]);
      const again = await migration.apply();
      expect(again.applied).toMatchObject({
        printRunsWritten: 0,
        ledgersWritten: 0,
        registerRowsLinked: 0,
      });
      expect(zoho.writes).toHaveLength(written);
      expect(await snapshot()).toBe(registerBefore);
    });

    it("reverts before the flip: puts the open run's counts back, re-mirrors from LAX, and is idempotent", async () => {
      const { revert } = wire();
      // The worker is still in the shadow: the revert would be undone by nothing, but sales would
      // stop reaching Print_Products, so it is refused.
      expect((await revert.apply()).refusal).toMatch(/not live/);
      await workerReports("live");
      const writtenBefore = zoho.writes.length;
      const preview = await revert.dryRun();
      expect(preview.restorations).toMatchObject({ to_restore: 5, zoho_edited_since_apply: 0 });
      expect(zoho.writes).toHaveLength(writtenBefore);

      const summary = await revert.apply();
      expect(summary).toMatchObject({ status: "finished", checkMismatches: 0 });
      expect(zoho.find("Print_Products", ids.p2)).toMatchObject({
        Total_Edition_Quantity: 4,
        Collector_Allocation: 0,
        Artist_Allocation: 3,
        LAX_Allocation: 1,
      });
      expect(zoho.findBy("Edition_Ledgers", "LAX_Mirror_Key", `group:${G(2)}`)?.Total_Edition).toBe(
        4,
      );

      const written = zoho.writes.length;
      const again = await revert.apply();
      expect(again.restorations).toMatchObject({ to_restore: 0, already_restored: 5 });
      expect(again.remirror).toMatchObject({ wrote: 0, failed: 0 });
      expect(zoho.writes).toHaveLength(written);
    });
  },
);
