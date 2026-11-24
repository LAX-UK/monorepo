import { randomUUID } from "node:crypto";
import { liveLedgerWrite, liveRunWriteBack } from "@auction/artwork-register-contracts";
import { type Database, closeDb, createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleZohoCatalogueRecordLock,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import type { CrmSyncResult } from "../../crm/crm-sync-result.js";
import { createDrizzlePrintRunLaxFactsReader } from "../catalogue/drizzle-print-run-lax-facts.reader.js";
import { CrmCatalogueMigrationZoho } from "../catalogue/migration/crm-catalogue-migration-zoho.js";
import { createDrizzleCatalogueMigrationLaxReader } from "../catalogue/migration/drizzle-migration-lax-reader.js";
import { FakeZohoCrm } from "../catalogue/migration/fake-zoho-crm.fixture.js";
import { createDrizzleOrderFulfilmentFactsReader } from "./drizzle-order-fulfilment-facts.reader.js";
import { OrderMirror } from "./order-mirror.js";
import { OrderRunFacts } from "./order-run-facts.js";
import { ZohoFulfilmentMirror } from "./zoho-fulfilment-mirror.js";
import { CrmZohoOrderRecords } from "./zoho-order-modules.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

const PAID = new Date("2026-11-20T10:00:00.000Z");

/**
 * The order mirror's catalogue step (PR 3c) as `worker_app`, against real Postgres: LAX Shop's
 * orders, editions and listings read through the worker's column grants, the register, and the
 * catalogue sync's own advisory lock. Zoho is faked at the CRM client.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "order mirror catalogue step (Postgres, worker_app)",
  { timeout: 120_000 },
  () => {
    const tag = randomUUID().slice(0, 8);
    let artistCode = "";
    let owner: pg.Pool;
    const zoho = new FakeZohoCrm();
    const shop = {
      party: randomUUID(),
      collector: randomUUID(),
      artist: randomUUID(),
      original: randomUUID(),
      openOriginal: randomUUID(),
      main: randomUUID(),
      companion: randomUUID(),
      open: randomUUID(),
    };
    const zp = { original: `${Date.now()}01`, openOriginal: `${Date.now()}02` };
    const group = () => `LAX-PRT-${artistCode}-ORD-26-0001`;
    const openGroup = () => `LAX-PRT-${artistCode}-ORD-26-0002`;
    const orders: string[] = [];
    const editions: string[] = [];

    /**
     * One worker_app pool for the whole file, closed after it: a pool per delivery would leave its
     * connections open and, beside the other files of the CI job, exhaust Postgres's slots.
     */
    let workerDb: Database | null = null;
    function wire() {
      if (!workerUrl) throw new Error("DATABASE_URL_WORKER is required");
      workerDb ??= createDb(workerUrl);
      const db = workerDb;
      const register = new DrizzleArtworkRegisterRepository(db);
      const facts = createDrizzleOrderFulfilmentFactsReader(db);
      const records = new CrmZohoOrderRecords({
        queryCoql: (q) => zoho.queryCoql(q),
        upsert: (i) => zoho.upsert(i),
        updateById: (i) => zoho.updateById(i),
        createRecord: async () => {
          throw new Error("the order mirror creates records by key only");
        },
      });
      const lax = createDrizzleCatalogueMigrationLaxReader({
        db,
        register,
        sales: createDrizzlePrintRunLaxFactsReader(db),
        orders: facts,
      });
      const catalogueZoho = new CrmCatalogueMigrationZoho(zoho);
      const lock = new DrizzleZohoCatalogueRecordLock(zohoListingLockPool(db));
      const log = { info: vi.fn(), warn: vi.fn() };
      const mirror = new OrderMirror({
        facts,
        register,
        zoho: records,
        fields: {
          orderRef: "LAX_Order_Ref",
          framingSpec: "LAX_Framing_Spec",
          dispatchPrints: "LAX_Prints",
        },
        mode: "live",
        collectorShare: true,
        runFacts: new OrderRunFacts({
          lax,
          zoho: catalogueZoho,
          records,
          lock,
          mode: "live",
          log,
        }),
        log,
      });
      const fulfilment = new ZohoFulfilmentMirror({
        groups: { deliver: async () => ({ outcome: "skipped", reason: "shadow_zoho_master" }) },
        orders: mirror,
      });
      return { fulfilment, lax, catalogueZoho, lock, db };
    }

    const paidEvent = (orderId: string) => ({
      eventType: "shop.order.paid",
      payload: { orderId },
    });

    /** Delivers as the consumer would: a retry is tried again, as BullMQ's backoff does. */
    async function deliverUntilDone(
      fulfilment: ZohoFulfilmentMirror,
      event: Parameters<ZohoFulfilmentMirror["deliver"]>[0],
    ): Promise<{ result: CrmSyncResult; tries: number }> {
      for (let tries = 1; tries <= 20; tries += 1) {
        const result = await fulfilment.deliver(event);
        if (result.outcome !== "retry") return { result, tries };
        await new Promise((resolve) => setTimeout(resolve, 5 * tries));
      }
      throw new Error("still retrying after 20 tries");
    }

    async function edition(
      listing: string,
      allocation: string,
      stockRef: number,
      extra: { number?: number; held?: boolean; status?: string } = {},
    ): Promise<string> {
      const id = randomUUID();
      editions.push(id);
      await owner.query(
        `insert into shop_edition (id, artwork_id, allocation, edition_number, stock_ref,
           held_for_buyer, listing_status)
         values ($1, $2, $3::shop_edition_allocation, $4, $5, $6, $7::shop_edition_listing_status)`,
        [
          id,
          listing,
          allocation,
          extra.number ?? null,
          stockRef,
          extra.held ?? false,
          extra.status ?? "authorised",
        ],
      );
      return id;
    }

    /** A paid order of one edition; answers the order id and its line id. */
    async function sell(listing: string, editionId: string, number: number | null) {
      const orderId = randomUUID();
      const lineId = randomUUID();
      orders.push(orderId);
      await owner.query(
        `insert into shop_order (id, identity_subject_id, fulfilment, merchandise_subtotal_pence,
           fulfilment_surcharge_pence, total_pence, idempotency_key, status, paid_at)
         values ($1, $2, 'uk_insured_delivery', 1000, 0, 1000, $3, 'paid', $4)`,
        [orderId, `subject-${tag}`, `order-run-facts-${orderId}`, PAID],
      );
      await owner.query(
        `insert into shop_order_line (id, order_id, edition_id, artwork_id, unit_price_pence,
           edition_number, print_label)
         values ($1, $2, $3, $4, 1000, $5, $6)`,
        [lineId, orderId, editionId, listing, number, number ? `${number}/24` : null],
      );
      await owner.query("update shop_edition set listing_status = 'sold' where id = $1", [
        editionId,
      ]);
      return { orderId, lineId };
    }

    const zohoRun = (id: string) => zoho.find("Print_Products", id) ?? {};
    const zohoLedger = (key: string) => zoho.findBy("Edition_Ledgers", "LAX_Mirror_Key", key) ?? {};

    beforeAll(async () => {
      if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
      owner = new pg.Pool({ connectionString: ownerUrl });
      await applyApplicationRoleGrants(ownerUrl);
      const ownerDb = createDb(ownerUrl);
      const ownerRegister = new DrizzleArtworkRegisterRepository(ownerDb);
      for (let i = 0; !artistCode; i += 1) {
        const n = (Number.parseInt(tag.slice(0, 4), 16) + i * 11) % 676;
        const candidate = `Y${String.fromCharCode(65 + Math.floor(n / 26))}${String.fromCharCode(65 + (n % 26))}`;
        const used = await owner.query("select 1 from artwork_register where artist_code = $1", [
          candidate,
        ]);
        if (used.rowCount === 0) artistCode = candidate;
      }
      const artist = { zohoArtistId: `${Date.now()}09`, name: `Painter ${tag}`, code: artistCode };
      for (const [n, zohoProductId] of [
        [1, zp.original],
        [2, zp.openOriginal],
      ] as const) {
        const created = await ownerRegister.create(
          {
            zohoProductId,
            stockCode: `LAX-ORI-${artistCode}-ORD-26-000${n}`,
            kind: "original",
            sourceOriginalId: null,
            title: `Original ${n}`,
            artist,
            medium: "Oil",
            dimensions: "60 x 80 cm",
            year: 2026,
            imageRefs: [],
            catalogueStatus: "Available",
          },
          "zoho",
          PAID,
        );
        if (!created.ok) throw new Error(created.reason);
      }
      await closeDb(ownerDb);

      for (const [party, name] of [
        [shop.party, `Artist ${tag}`],
        [shop.collector, `Collector ${tag}`],
      ]) {
        await owner.query("insert into shop_party (id, display_name) values ($1, $2)", [
          party,
          name,
        ]);
      }
      await owner.query("insert into shop_artist (id, party_id, slug) values ($1, $2, $3)", [
        shop.artist,
        shop.party,
        `order-run-facts-${tag}`,
      ]);
      for (const [id, zohoProductId, n] of [
        [shop.original, zp.original, 1],
        [shop.openOriginal, zp.openOriginal, 2],
      ] as const) {
        await owner.query(
          `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation,
             import_key, zoho_product_id)
           values ($1, $2, $3, $4, false, $5, $6)`,
          [id, `orf-o${n}-${tag}`, `Original ${n}`, shop.artist, `orf:${tag}:o${n}`, zohoProductId],
        );
      }
      // A numbered main run (A3 Hahnemühle, unframed or black frame) and its A2 cotton companion.
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation,
           import_key, source_original_artwork_id, run_kind, run_role, run_template, run_size,
           alloc_buyer, alloc_artist, alloc_lax, print_size, print_paper, frames_offered)
         values ($1, $2, 'Prints', $3, true, $4, $5, 'limited', 'main', 'lax_standard', 24, 10, 10,
           4, 'A3', 'Hahnemühle Photo Rag', '{UNF,FRB}')`,
        [shop.main, `orf-main-${tag}`, shop.artist, `orf:${tag}:main`, shop.original],
      );
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation,
           import_key, source_original_artwork_id, run_kind, run_role, run_template, run_size,
           alloc_buyer, alloc_artist, alloc_lax, print_size, print_paper, main_run_artwork_id,
           frames_offered)
         values ($1, $2, 'Prints A2', $3, true, $4, $5, 'limited', 'companion', 'lax_standard', 24,
           10, 10, 4, 'A2', 'Cotton Rag', $6, '{UNF}')`,
        [
          shop.companion,
          `orf-comp-${tag}`,
          shop.artist,
          `orf:${tag}:comp`,
          shop.original,
          shop.main,
        ],
      );
      // An open run of the second original, which has not sold yet: collector prints are held.
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation,
           import_key, source_original_artwork_id, run_kind, run_role, open_ratio_buyer,
           open_ratio_artist, open_ratio_lax, print_size, print_paper, frames_offered)
         values ($1, $2, 'Open prints', $3, true, $4, $5, 'open', 'main', 10, 10, 4, 'A4',
           'Munken', '{UNF}')`,
        [shop.open, `orf-open-${tag}`, shop.artist, `orf:${tag}:open`, shop.openOriginal],
      );

      const runRecord = (
        id: string,
        fields: Record<string, unknown>,
        ledgerKey: string,
        open = false,
      ) => {
        zoho.seed("Print_Products", {
          id,
          Name: `Run ${id}`,
          Edition_Type: open ? "Open" : "Numbered",
          Print_Sold: false,
          LAX_Sync_State: "Applied",
          ...fields,
        });
        zoho.seed("Edition_Ledgers", {
          LAX_Mirror_Key: ledgerKey,
          Linked_Print_Product_Group: { id },
          Total_Edition: open ? null : 24,
          Assigned_To_Client: 0,
          Assigned_To_Artist: 0,
          Assigned_To_LAX: 0,
          Print_Sold: 0,
          ...(open ? { Held_For_Collector: 0 } : {}),
        });
      };
      runRecord(
        "9100001",
        {
          Linked_Original_Artwork: { id: zp.original },
          Run_Role: "Main",
          Total_Edition_Quantity: 24,
          Collector_Allocation: 10,
          Artist_Allocation: 10,
          LAX_Allocation: 4,
          Print_Size: "A3",
          Print_Paper: "HAH",
          Frames_Offered: ["UNF", "FRB"],
          Print_Group_ID: group(),
          LAX_Run_Ref: `${group()}-A3-HAH`,
        },
        `group:${group()}`,
      );
      runRecord(
        "9100002",
        {
          Linked_Original_Artwork: { id: zp.original },
          Run_Role: "Companion",
          Main_Print_Run: { id: "9100001" },
          Total_Edition_Quantity: 24,
          Print_Size: "A2",
          Print_Paper: "COT",
          Frames_Offered: ["UNF"],
          LAX_Run_Ref: `${group()}-A2-COT`,
        },
        `run:${group()}-A2-COT`,
      );
      runRecord(
        "9100003",
        {
          Linked_Original_Artwork: { id: zp.openOriginal },
          Run_Role: "Main",
          Open_Ratio_Collector: 10,
          Open_Ratio_Artist: 10,
          Open_Ratio_LAX: 4,
          Print_Size: "A4",
          Print_Paper: "MUN",
          Frames_Offered: ["UNF"],
          Print_Group_ID: openGroup(),
          LAX_Run_Ref: `${openGroup()}-A4-MUN`,
        },
        `group:${openGroup()}`,
        true,
      );
    });

    afterAll(async () => {
      if (workerDb) await closeDb(workerDb);
      if (!owner) return;
      const client = await owner.connect();
      try {
        await client.query("begin");
        await client.query("set local session_replication_role = replica");
        await client.query("delete from shop_fulfilment where order_id = any($1)", [orders]);
        await client.query("delete from shop_order_line where order_id = any($1)", [orders]);
        await client.query("delete from shop_order where id = any($1)", [orders]);
        await client.query("delete from shop_edition where id = any($1)", [editions]);
        await client.query("delete from shop_artwork where id = any($1)", [
          [shop.main, shop.companion, shop.open],
        ]);
        await client.query("delete from shop_artwork where id = any($1)", [
          [shop.original, shop.openOriginal],
        ]);
        await client.query("delete from shop_artist where id = $1", [shop.artist]);
        await client.query("delete from shop_party where id = any($1)", [
          [shop.party, shop.collector],
        ]);
        await client.query("commit");
      } finally {
        client.release();
        await owner.end();
      }
    });

    it("keeps the main run's LAX_* facts and ledger from a paid order; a second pass writes nothing", async () => {
      const { fulfilment } = wire();
      const ed = await edition(shop.main, "original_buyer_entitlement", 7, { number: 7 });
      const { orderId } = await sell(shop.main, ed, 7);

      const { result } = await deliverUntilDone(fulfilment, paidEvent(orderId));
      expect(result.outcome).toBe("success");
      expect(zohoRun("9100001")).toMatchObject({
        LAX_First_Sale: "2026-11-20",
        LAX_Highest_Number_Allocated: 7,
        LAX_Allocated_COL: 1,
        LAX_Allocated_ART: 0,
        LAX_Allocated_LAX: 0,
        Print_Sold: true,
      });
      expect(zohoLedger(`group:${group()}`)).toMatchObject({
        Assigned_To_Client: 1,
        Print_Sold: 1,
      });
      expect(zoho.findBy("Print_SKUs", "SKU", `${group()}-A3-HAH-UNF-COL`)).toMatchObject({
        Linked_Print_Product_Group: { id: "9100001" },
      });

      const before = zoho.writes.length;
      expect((await fulfilment.deliver(paidEvent(orderId))).outcome).toBe("skipped");
      expect(zoho.writes.length).toBe(before);
    });

    it("no conflict between the two LAX writers: the catalogue sync's write-back finds nothing to change", async () => {
      const { lax, catalogueZoho } = wire();
      const run = await lax.run(shop.main);
      const record = await catalogueZoho.liveRun("9100001");
      if (!run || !record) throw new Error("run not read");
      const ids = { printGroupId: group(), runRef: `${group()}-A3-HAH` };
      expect(
        liveRunWriteBack({ lax: run, zoho: record, ids, syncState: "Applied", syncIssue: "" }),
      ).toBeNull();
      const ledger = await catalogueZoho.ledgerByKey(`group:${group()}`);
      expect(liveLedgerWrite(run, `group:${group()}`, "9100001", ledger).write).toBeNull();
    });

    it("keeps a companion run's own record and ledger, apart from the main run's", async () => {
      const { fulfilment } = wire();
      const ed = await edition(shop.companion, "artist", 3, { number: 3 });
      const { orderId } = await sell(shop.companion, ed, 3);
      const main = { ...zohoRun("9100001") };

      expect((await deliverUntilDone(fulfilment, paidEvent(orderId))).result.outcome).toBe(
        "success",
      );
      expect(zohoRun("9100002")).toMatchObject({
        LAX_First_Sale: "2026-11-20",
        LAX_Highest_Number_Allocated: 3,
        LAX_Allocated_ART: 1,
        Print_Sold: true,
      });
      expect(zohoLedger(`run:${group()}-A2-COT`)).toMatchObject({
        Assigned_To_Artist: 1,
        Print_Sold: 1,
      });
      expect(zoho.findBy("Print_SKUs", "SKU", `${group()}-A2-COT-UNF-ART`)).toMatchObject({
        Linked_Print_Product_Group: { id: "9100002" },
      });
      expect(zohoRun("9100001")).toEqual(main);
    });

    it("concurrent orders of one run: each is applied once, under the run's lock, and the totals are right", async () => {
      const sold = await Promise.all(
        [11, 12, 13, 14].map(async (n) => {
          const ed = await edition(shop.main, n % 2 === 0 ? "artist" : "lax", n, { number: n });
          return sell(shop.main, ed, n);
        }),
      );
      const results = await Promise.all(
        sold.map(({ orderId }) => deliverUntilDone(wire().fulfilment, paidEvent(orderId))),
      );
      for (const { result } of results) expect(result.outcome).not.toBe("fatal");
      expect(zohoRun("9100001")).toMatchObject({
        LAX_Highest_Number_Allocated: 14,
        LAX_Allocated_COL: 1,
        LAX_Allocated_ART: 2,
        LAX_Allocated_LAX: 2,
      });
      expect(zohoLedger(`group:${group()}`)).toMatchObject({
        Assigned_To_Client: 1,
        Assigned_To_Artist: 2,
        Assigned_To_LAX: 2,
        Print_Sold: 5,
      });
      // A full pass over every order now changes nothing.
      const before = zoho.writes.length;
      for (const { orderId } of sold) {
        expect((await wire().fulfilment.deliver(paidEvent(orderId))).outcome).toBe("skipped");
      }
      expect(zoho.writes.length).toBe(before);
    });

    it("retries while the catalogue sync holds the run's record, and writes nothing meanwhile", async () => {
      const { lock } = wire();
      const ed = await edition(shop.main, "lax", 15, { number: 15 });
      const { orderId } = await sell(shop.main, ed, 15);
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let entered: () => void = () => undefined;
      const inside = new Promise<void>((resolve) => {
        entered = resolve;
      });
      // The live catalogue sync applying the same record, in another session.
      const sync = lock.tryWithRecordLock("Print_Products", "9100001", async () => {
        entered();
        await held;
      });
      await inside;
      const before = zohoRun("9100001").LAX_Highest_Number_Allocated;
      const busy = await wire().fulfilment.deliver(paidEvent(orderId));
      expect(busy.outcome).toBe("retry");
      expect(busy.outcome === "retry" && (busy.error as CrmGatewayError).code).toBe(
        "catalogue_record_busy",
      );
      expect(zohoRun("9100001").LAX_Highest_Number_Allocated).toBe(before);
      release();
      expect((await sync).acquired).toBe(true);
      expect((await wire().fulfilment.deliver(paidEvent(orderId))).outcome).toBe("success");
      expect(zohoRun("9100001")).toMatchObject({ LAX_Highest_Number_Allocated: 15 });
    });

    it("a refund (or a cancelled paid order) lowers the counts and a lower highest number follows", async () => {
      const { fulfilment } = wire();
      const ed = await edition(shop.main, "lax", 20, { number: 20 });
      const { orderId, lineId } = await sell(shop.main, ed, 20);
      await deliverUntilDone(fulfilment, paidEvent(orderId));
      expect(zohoRun("9100001")).toMatchObject({
        LAX_Highest_Number_Allocated: 20,
        LAX_Allocated_LAX: 4,
      });

      await owner.query("update shop_order_line set released_at = now() where id = $1", [lineId]);
      const released = await deliverUntilDone(fulfilment, {
        eventType: "shop.edition.released",
        payload: { orderId },
      });
      expect(released.result.outcome).toBe("success");
      expect(zohoRun("9100001")).toMatchObject({
        LAX_Highest_Number_Allocated: 15,
        LAX_Allocated_LAX: 3,
      });
      expect(zohoLedger(`group:${group()}`)).toMatchObject({ Assigned_To_LAX: 3 });
    });

    it("a write Zoho refuses half way is finished by the retry, nothing written twice", async () => {
      const ed = await edition(shop.companion, "lax", 4, { number: 4 });
      const { orderId } = await sell(shop.companion, ed, 4);
      zoho.refuseNextWrite("9100002");
      const first = await wire().fulfilment.deliver(paidEvent(orderId));
      expect(first.outcome).toBe("fatal");
      const ledgerWrites = zoho.writes.filter((w) => w.module === "Edition_Ledgers").length;
      expect(zohoLedger(`run:${group()}-A2-COT`)).toMatchObject({ Assigned_To_LAX: 1 });

      expect((await wire().fulfilment.deliver(paidEvent(orderId))).outcome).toBe("success");
      expect(zoho.writes.filter((w) => w.module === "Edition_Ledgers").length).toBe(ledgerWrites);
      expect(zohoRun("9100002")).toMatchObject({
        LAX_Highest_Number_Allocated: 4,
        LAX_Allocated_LAX: 1,
      });
    });

    it("refuses a frame outside the run's Zoho offer, and keeps the other facts", async () => {
      const ed = await edition(shop.companion, "artist", 5, { number: 5 });
      const { orderId } = await sell(shop.companion, ed, 5);
      await owner.query("update shop_artwork set print_frame = 'FRB' where id = $1", [
        shop.companion,
      ]);
      try {
        const result = await wire().fulfilment.deliver(paidEvent(orderId));
        expect(result.outcome).toBe("fatal");
        expect(result.outcome === "fatal" && (result.error as CrmGatewayError).message).toMatch(
          /frame_not_offered/,
        );
        expect(zoho.findBy("Print_SKUs", "SKU", `${group()}-A2-COT-FRB-ART`)).toBeUndefined();
        expect(zohoLedger(`run:${group()}-A2-COT`)).toMatchObject({ Assigned_To_Artist: 2 });
      } finally {
        await owner.query("update shop_artwork set print_frame = null where id = $1", [
          shop.companion,
        ]);
      }
    });

    const openHeld: string[] = [];

    it("open run before the original sells: the ledger shows the prints held for the collector", async () => {
      for (const ref of [1, 2, 3])
        openHeld.push(await edition(shop.open, "lax", ref, { held: true }));
      await edition(shop.open, "artist", 4);
      const { result } = await deliverUntilDone(wire().fulfilment, {
        eventType: "shop.editions.allocated",
        aggregateId: shop.open,
      });
      expect(result.outcome).toBe("success");
      expect(zohoLedger(`group:${openGroup()}`)).toMatchObject({
        Held_For_Collector: 3,
        Print_Sold: 0,
      });
    });

    it("open run: one held print sold by LAX, then the original sells mid-run and the rest transfer", async () => {
      const [first, ...rest] = openHeld as [string, ...string[]];
      // LAX sells one held print while the original is unsold: it counts as LAX's.
      const { orderId } = await sell(shop.open, first, null);
      const openKey = `group:${openGroup()}`;

      // The original sells while the order is being mirrored: the unsold held prints transfer
      // to the collector; the one LAX sold stays LAX's (collector-transfer.ts, by SQL here).
      const transfer = async () => {
        await owner.query(
          `update shop_edition set allocation = 'original_buyer_entitlement', held_for_buyer = false,
             collector_hold_ended_at = now(), owner_party_id = $2, listing_status = 'not_authorised'
           where id = any($1)`,
          [rest, shop.collector],
        );
        await owner.query(
          "update shop_edition set held_for_buyer = false, collector_hold_ended_at = now() where id = $1",
          [first],
        );
      };
      const [order] = await Promise.all([
        deliverUntilDone(wire().fulfilment, paidEvent(orderId)),
        transfer(),
      ]);
      expect(order.result.outcome).toBe("success");
      // The transfer emits shop.editions.allocated on the run: its facts are brought into line,
      // whichever of the two ran first.
      const { result } = await deliverUntilDone(wire().fulfilment, {
        eventType: "shop.editions.allocated",
        aggregateId: shop.open,
      });
      expect(["success", "skipped"]).toContain(result.outcome);
      expect(zohoLedger(openKey)).toMatchObject({
        Held_For_Collector: 0,
        Assigned_To_LAX: 1,
        Assigned_To_Client: 0,
        Print_Sold: 1,
      });
      expect(zohoRun("9100003")).toMatchObject({ LAX_First_Sale: "2026-11-20", Print_Sold: true });
      // Rule 6: an open run's numbered limit fields are never written.
      expect(zohoRun("9100003").LAX_Allocated_LAX).toBeUndefined();
      expect(zoho.findBy("Print_SKUs", "SKU", `${openGroup()}-A4-MUN-UNF-LAX`)).toBeDefined();

      const before = zoho.writes.length;
      await wire().fulfilment.deliver({
        eventType: "shop.editions.allocated",
        aggregateId: shop.open,
      });
      await wire().fulfilment.deliver(paidEvent(orderId));
      expect(zoho.writes.length).toBe(before);
    });

    it("an offer changed after a sale never refuses that sale; a held size change never refuses LAX's sales (review 1)", async () => {
      const { fulfilment } = wire();
      const ed = await edition(shop.main, "lax", 21, { number: 21 });
      const { orderId } = await sell(shop.main, ed, 21);
      expect((await deliverUntilDone(fulfilment, paidEvent(orderId))).result.outcome).toBe(
        "success",
      );
      const sku = `${group()}-A3-HAH-UNF-LAX`;
      expect(zoho.findBy("Print_SKUs", "SKU", sku)).toBeDefined();
      const record = zohoRun("9100001");
      try {
        // Staff remove UNF in Zoho and LAX applies it: the sale already made still stands.
        Object.assign(record, { Frames_Offered: ["FRB"] });
        await owner.query("update shop_artwork set frames_offered = '{FRB}' where id = $1", [
          shop.main,
        ]);
        const before = zoho.writes.length;
        const redelivered = await fulfilment.deliver(paidEvent(orderId));
        expect(redelivered).toEqual({ outcome: "skipped", reason: "order_already_in_sync" });
        expect(zoho.writes.length).toBe(before);

        // Staff change the size to A2; the catalogue sync holds it, so LAX still sells A3 FRB.
        Object.assign(record, { Print_Size: "A2" });
        await owner.query("update shop_artwork set print_frame = 'FRB' where id = $1", [shop.main]);
        const next = await edition(shop.main, "artist", 22, { number: 22 });
        const sale = await sell(shop.main, next, 22);
        const { result } = await deliverUntilDone(wire().fulfilment, paidEvent(sale.orderId));
        expect(result.outcome).toBe("success");
        expect(zoho.findBy("Print_SKUs", "SKU", `${group()}-A3-HAH-FRB-ART`)).toMatchObject({
          Linked_Print_Product_Group: { id: "9100001" },
        });
        expect(zohoRun("9100001")).toMatchObject({ LAX_Highest_Number_Allocated: 22 });
      } finally {
        Object.assign(record, { Frames_Offered: ["UNF", "FRB"], Print_Size: "A3" });
        await owner.query(
          "update shop_artwork set frames_offered = '{UNF,FRB}', print_frame = null where id = $1",
          [shop.main],
        );
      }
    });

    it("a companion ledger not in Zoho yet: the order's main run is still kept, then the retry completes it (review 2)", async () => {
      const mainEd = await edition(shop.main, "lax", 23, { number: 23 });
      const compEd = await edition(shop.companion, "lax", 9, { number: 9 });
      const orderId = randomUUID();
      orders.push(orderId);
      await owner.query(
        `insert into shop_order (id, identity_subject_id, fulfilment, merchandise_subtotal_pence,
           fulfilment_surcharge_pence, total_pence, idempotency_key, status, paid_at)
         values ($1, $2, 'uk_insured_delivery', 2000, 0, 2000, $3, 'paid', $4)`,
        [orderId, `subject-${tag}`, `order-run-facts-${orderId}`, PAID],
      );
      for (const [ed, listing, n] of [
        [mainEd, shop.main, 23],
        [compEd, shop.companion, 9],
      ] as const) {
        await owner.query(
          `insert into shop_order_line (id, order_id, edition_id, artwork_id, unit_price_pence,
             edition_number, print_label)
           values ($1, $2, $3, $4, 1000, $5, $6)`,
          [randomUUID(), orderId, ed, listing, n, `${n}/24`],
        );
        await owner.query("update shop_edition set listing_status = 'sold' where id = $1", [ed]);
      }
      await owner.query(
        `insert into shop_fulfilment (order_id, option, status, carrier, tracking_number)
         values ($1, 'uk_insured_delivery', 'in_transit', 'DPD', '15501234')`,
        [orderId],
      );
      const { rows } = await owner.query<{ reference: string }>(
        "select reference from shop_order where id = $1",
        [orderId],
      );
      const reference = rows[0]?.reference ?? "";
      const compKey = `run:${group()}-A2-COT`;
      const ledgers = zoho.records.Edition_Ledgers;
      const compLedger = ledgers.find((row) => row.LAX_Mirror_Key === compKey);
      if (!compLedger) throw new Error("no companion ledger");
      ledgers.splice(ledgers.indexOf(compLedger), 1);
      try {
        const first = await wire().fulfilment.deliver(paidEvent(orderId));
        expect(first.outcome).toBe("retry");
        expect(first.outcome === "retry" && (first.error as CrmGatewayError).code).toBe(
          "edition_ledger_not_in_zoho",
        );
        // The rest of the order is written first: its dispatch, with both prints in the parcel,
        // and the main run on the same order is in step already.
        const prints = String(
          zoho.findBy("Dispatch_Fulfilments", "LAX_Order_Ref", reference)?.LAX_Prints,
        );
        expect(prints).toContain(`${group()}-A3-HAH-UNF-LAX`);
        expect(prints).toContain(`${group()}-A2-COT-UNF-LAX`);
        expect(zohoRun("9100001")).toMatchObject({ LAX_Highest_Number_Allocated: 23 });
      } finally {
        ledgers.push(compLedger);
      }
      const { result } = await deliverUntilDone(wire().fulfilment, paidEvent(orderId));
      expect(result.outcome).toBe("success");
      expect(zohoRun("9100002")).toMatchObject({ LAX_Highest_Number_Allocated: 9 });
      const before = zoho.writes.length;
      expect((await wire().fulfilment.deliver(paidEvent(orderId))).outcome).toBe("skipped");
      expect(zoho.writes.length).toBe(before);
    });
    it("a swap stays in its run, and the run's facts follow it (review 4)", async () => {
      const ed = await edition(shop.main, "lax", 24, { number: 24 });
      const { orderId, lineId } = await sell(shop.main, ed, 24);
      expect((await deliverUntilDone(wire().fulfilment, paidEvent(orderId))).result.outcome).toBe(
        "success",
      );
      expect(zohoRun("9100001")).toMatchObject({ LAX_Highest_Number_Allocated: 24 });

      // shop-api's swap (drizzle-print-swap.store.ts): another print of the same run is sent.
      const instead = await edition(shop.main, "lax", 19, { number: 19 });
      await owner.query("update shop_edition set listing_status = 'withdrawn' where id = $1", [ed]);
      await owner.query("update shop_edition set listing_status = 'sold' where id = $1", [instead]);
      await owner.query(
        `update shop_order_line set edition_id = $2, edition_number = 19, print_label = '19/24',
           swapped_from_edition_id = $3 where id = $1`,
        [lineId, instead, ed],
      );
      const swapped = await deliverUntilDone(wire().fulfilment, {
        eventType: "shop.print.swapped",
        payload: { orderId },
      });
      expect(swapped.result.outcome).toBe("success");
      expect(zohoRun("9100001")).toMatchObject({ LAX_Highest_Number_Allocated: 23 });
      const { lax, catalogueZoho } = wire();
      const run = await lax.run(shop.main);
      const ledger = await catalogueZoho.ledgerByKey(`group:${group()}`);
      if (!run) throw new Error("run not read");
      expect(liveLedgerWrite(run, `group:${group()}`, "9100001", ledger).write).toBeNull();
      const before = zoho.writes.length;
      expect((await wire().fulfilment.deliver(paidEvent(orderId))).outcome).toBe("skipped");
      expect(zoho.writes.length).toBe(before);
    });
  },
);
