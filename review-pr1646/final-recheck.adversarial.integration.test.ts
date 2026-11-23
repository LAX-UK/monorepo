import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import {
  DrizzleZohoCatalogueMigrationStore,
  DrizzleZohoCutoverLock,
  DrizzleZohoCutoverWorkerModes,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import { GROUP_MIRROR_SKIP } from "@auction/types";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CatalogueMigrationService } from "./catalogue-migration-service.js";
import { CatalogueRevertService } from "./catalogue-revert-service.js";
import { CrmCatalogueMigrationZoho } from "./crm-catalogue-migration-zoho.js";
import { CUTOVER_WORKER_FRESH_MS, cutoverGuard } from "./cutover-guard.js";
import { FakeZohoCrm } from "./fake-zoho-crm.fixture.js";
import type { CatalogueMigrationZoho, MigrationLaxRunFacts } from "./migration-ports.js";
import { laxRunFacts } from "./migration-test-support.fixture.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * Final recheck of PR #1646 (reviewer's own): the write-ahead journal, the advisory lock and the
 * running-worker guard against real Postgres, connected as worker_app. LAX and Zoho are faked.
 */
describe.skipIf(!ownerUrl || !workerUrl)("final recheck (Postgres, worker_app)", () => {
  const tag = randomUUID().slice(0, 8);
  const G = `LAX-PRT-QQ-REC-26-${String(Date.now() % 10000).padStart(4, "0")}`;
  const listing = `recheck-open-${tag}`;
  const pId = `${Date.now()}77`;
  let owner: pg.Pool;
  const instances: string[] = [];
  const log = { info: vi.fn(), warn: vi.fn() };

  beforeAll(async () => {
    owner = new pg.Pool({ connectionString: ownerUrl });
    await applyApplicationRoleGrants(ownerUrl as string);
    // Only this file's instances count: clear every report so other files' cannot pass the guard.
  });
  afterAll(async () => {
    await owner.query("delete from zoho_catalogue_cutover_worker where instance_id = any($1)", [
      instances,
    ]);
    await owner.end();
  });

  function zohoWithOpenRun() {
    const zoho = new FakeZohoCrm();
    zoho.seed("Print_Products", {
      id: pId,
      Name: "Recheck",
      Print_Group_ID: G,
      Edition_Type: "Open",
      Total_Edition_Quantity: 40,
      Collector_Allocation: 0,
      Artist_Allocation: 28,
      LAX_Allocation: 12,
      Linked_Original_Artwork: { id: "5000000002" },
    });
    zoho.seed("Edition_Ledgers", {
      LAX_Mirror_Key: `group:${G}`,
      Linked_Print_Product_Group: { id: pId },
      Total_Edition: 40,
    });
    return zoho;
  }

  function runs(): MigrationLaxRunFacts[] {
    return [
      laxRunFacts({
        artworkId: listing,
        title: "Recheck",
        original: { zohoProductId: "5000000002", stockCode: G.replace("PRT", "ORI") },
        originalRegisterId: "reg-x",
        registerZohoId: pId,
        edition: { type: "open", ratio: { collector: 0, artist: 70, lax: 30 } },
        proofs: { AP: null, PP: null, HC: null, BAT: null },
        actuals: { collector: 0, artist: 3, lax: 1, heldForCollector: 0 },
      }),
    ];
  }

  async function report(instanceId: string, groupMode: string, seenAgoMs = 0) {
    instances.push(instanceId);
    const seen = new Date(Date.now() - seenAgoMs);
    await owner.query(
      `insert into zoho_catalogue_cutover_worker (instance_id, fulfilment_mode, group_mode, catalogue_mode, started_at, seen_at)
       values ($1, 'live', $2, 'off', $3, $3)
       on conflict (instance_id) do update set group_mode = excluded.group_mode, seen_at = excluded.seen_at`,
      [instanceId, groupMode, seen],
    );
  }

  function wire(
    zoho: FakeZohoCrm,
    only: string[],
    wrap?: (z: CatalogueMigrationZoho) => CatalogueMigrationZoho,
  ) {
    const db = createDb(workerUrl as string);
    const store = new DrizzleZohoCatalogueMigrationStore(db);
    const modes = new DrizzleZohoCutoverWorkerModes(db);
    const guard = cutoverGuard(
      {
        seenSince: async (since) =>
          (await modes.seenSince(since)).filter((w) => only.includes(w.instanceId)),
      },
      () => new Date(),
    );
    const lock = new DrizzleZohoCutoverLock(zohoListingLockPool(db));
    const crm = new CrmCatalogueMigrationZoho(zoho);
    const laxRuns = runs();
    const migration = new CatalogueMigrationService({
      lax: { runs: async () => laxRuns, soldSkus: async () => [] },
      zoho: wrap ? wrap(crm) : crm,
      register: {
        issuePrintGroup: vi.fn(async () => ({
          ok: false as const,
          reason: "print_group_exists" as const,
          message: "x",
        })),
      },
      report: store,
      deliveries: {
        closeOpenForEventTypes: vi.fn(async () => 0),
        countOpenForEventTypes: vi.fn(async () => 0),
      },
      lock,
      guard,
      log,
    });
    const revert = new CatalogueRevertService({
      report: store,
      lock,
      guard,
      zoho: crm,
      lax: { runs: async () => laxRuns },
      groups: {
        deliver: vi.fn(async () => ({
          outcome: "skipped" as const,
          reason: GROUP_MIRROR_SKIP.alreadyInSync,
        })),
        preview: vi.fn(async () => ({ planned: true as const, code: G, wouldWrite: {} })),
      },
      log,
    });
    return { migration, revert, store, lock };
  }

  async function journalRows(laxArtworkId: string) {
    return (
      await owner.query<{
        field: string;
        state: string;
        before_value: { value: unknown };
        target_ref: string;
      }>(
        "select field, state, before_value, target_ref from zoho_catalogue_migration_journal where lax_artwork_id = $1 order by planned_at, field",
        [laxArtworkId],
      )
    ).rows;
  }

  it("P1 guard: no report, stale shadow report, mixed shadow+live instances are refused; nothing written", async () => {
    const a = `recheck-a-${tag}`;
    const b = `recheck-b-${tag}`;
    const zoho = zohoWithOpenRun();
    const { migration } = wire(zoho, [a, b]);
    expect((await migration.apply()).refusal).toMatch(/No running worker/);
    await report(a, "shadow", CUTOVER_WORKER_FRESH_MS + 30_000);
    expect((await migration.apply()).refusal).toMatch(/No running worker/);
    await report(a, "shadow");
    await report(b, "live");
    expect((await migration.apply()).refusal).toMatch(/not in the cut-over's shadow/);
    expect(zoho.writes).toEqual([]);
    expect(await journalRows(listing)).toEqual([]);
  });

  it("P2 lock held by another connection: apply refused, zero writes, zero journal rows; freed when that session ends", async () => {
    const a = `recheck-a-${tag}`;
    await report(a, "shadow");
    const zoho = zohoWithOpenRun();
    const { migration } = wire(zoho, [a]);
    const other = new pg.Client({ connectionString: ownerUrl });
    await other.connect();
    const got = await other.query(
      "select pg_try_advisory_lock(hashtext('zoho_catalogue_cutover')) as l",
    );
    expect(got.rows[0]?.l).toBe(true);
    const refused = await migration.apply();
    expect(refused.status).toBe("refused");
    expect(refused.refusal).toMatch(/Another apply or revert apply/);
    expect(zoho.writes).toEqual([]);
    expect(await journalRows(listing)).toEqual([]);
    // The holder's process dies: Postgres frees the lock with its session.
    await other.end();
    const ok = await migration.apply();
    expect(ok.status).toBe("finished");
    // And the apply released it on exit: another session can take it now.
    const probe = new pg.Client({ connectionString: ownerUrl });
    await probe.connect();
    const again = await probe.query(
      "select pg_try_advisory_lock(hashtext('zoho_catalogue_cutover')) as l",
    );
    expect(again.rows[0]?.l).toBe(true);
    await probe.end();
  });

  it("P3 journal rows are committed (visible to another connection, state planned, before values) when the Zoho write is sent; crash then revert writes nothing", async () => {
    const a = `recheck-a-${tag}`;
    await report(a, "shadow");
    const id = `recheck-crash-${tag}`;
    const zoho = zohoWithOpenRun();
    const seenAtSend: { field: string; state: string; before_value: { value: unknown } }[][] = [];
    const base = wire(zoho, [a], (crm) => ({
      printRuns: () => crm.printRuns(),
      ledgers: () => crm.ledgers(),
      skus: () => crm.skus(),
      printRun: (x) => crm.printRun(x),
      ledgerByKey: (k) => crm.ledgerByKey(k),
      upsertPrintRun: (w, k) => crm.upsertPrintRun(w, k),
      upsertLedger: (w) => crm.upsertLedger(w),
      updatePrintRun: async () => {
        // Read from another connection: only a committed row is visible.
        seenAtSend.push(await journalRows(id));
        throw new Error("SIGKILL before the request left");
      },
    }));
    // The listing id differs for this case so the journal rows are this test's own.
    const laxRuns = await (
      base.migration as unknown as {
        deps: { lax: { runs: () => Promise<MigrationLaxRunFacts[]> } };
      }
    ).deps.lax.runs();
    (laxRuns[0] as MigrationLaxRunFacts).artworkId = id;
    // The settle cannot be recorded either (the process is gone).
    base.store.journalSettled = async () => {
      throw new Error("process gone");
    };
    await base.migration.apply();
    expect(seenAtSend).toHaveLength(1);
    const atSend = Object.fromEntries(
      (seenAtSend[0] ?? []).map((r) => [r.field, [r.state, r.before_value.value]]),
    );
    expect(atSend).toMatchObject({
      Total_Edition_Quantity: ["planned", 40],
      Collector_Allocation: ["planned", 0],
      Artist_Allocation: ["planned", 28],
      LAX_Allocation: ["planned", 12],
    });
    expect(zoho.find("Print_Products", pId)).toMatchObject({
      Total_Edition_Quantity: 40,
      Artist_Allocation: 28,
    });

    // Revert: running system now live. Nothing to put back on the run; Zoho untouched.
    await report(a, "live");
    const { revert } = wire(zoho, [a]);
    const before = zoho.writes.filter((w) => w.id === pId).length;
    const s = await revert.apply();
    expect(s.status).toBe("finished");
    expect(zoho.writes.filter((w) => w.id === pId).length).toBe(before);
    expect(zoho.find("Print_Products", pId)).toMatchObject({
      Total_Edition_Quantity: 40,
      Collector_Allocation: 0,
      Artist_Allocation: 28,
      LAX_Allocation: 12,
    });
  });
});
