/**
 * Final recheck 2 of PR #1616: adversarial tests against the real reader and the real service,
 * with a fake Zoho that answers COQL the way Zoho does (filter, order by Modified_Time then id as
 * a bigint, 200-row pages, more_records), a wall clock that stamps saves to the second, and an
 * in-memory ledger with the Postgres store's semantics (GREATEST, text order of ids).
 * Scratch only: never part of the PR branch.
 */
import type {
  IZohoCatalogueSyncRecordLedger,
  IZohoCatalogueSyncReport,
  IZohoCatalogueSyncWatermark,
  ZohoCatalogueModule,
  ZohoCatalogueOutcome,
  ZohoCatalogueOutcomeInput,
  ZohoCatalogueRecordFacts,
  ZohoCatalogueRunEnd,
  ZohoCatalogueRunStart,
  ZohoCatalogueSeenRecord,
  ZohoCatalogueUnseenPage,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { CrmCoqlPage, CrmCoqlQuery } from "../../crm/crm-gateway.js";
import {
  CATALOGUE_WATERMARK_OVERLAP_MS,
  DELETED_RUN_CHECK_LIMIT,
  ZohoCatalogueSyncService,
} from "./catalogue-sync-service.js";
import { NO_SALES } from "./print-run-lax-facts.js";
import { CoqlZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

// ---------------------------------------------------------------- fake Zoho (COQL semantics)

const S0 = Date.parse("2026-11-23T02:30:00Z") / 1000; // a second, in epoch seconds
const BASE = 4_700_000_000_000_000_000n; // 19-digit ids, as Zoho's

/** Zoho answers times in the org's zone; London in summer is +01:00, to test the round trip. */
function zohoTime(sec: number): string {
  const d = new Date((sec + 3600) * 1000).toISOString().slice(0, 19);
  return `${d}+01:00`;
}
const secOf = (s: string) => Math.floor(Date.parse(s) / 1000);

type Rec = { id: string; sec: number };

class ZohoSim implements CrmCoqlQuery {
  readonly recs = new Map<string, Rec>();
  readonly queries: string[] = [];
  /** Wall clock, epoch seconds: every save is stamped with it. */
  clock = S0;
  credits = 1_000_000;
  /** "bigint": Zoho compares and orders ids as numbers. "string": `id >` compared as text. */
  idGt: "bigint" | "string" = "bigint";
  /** Called before every keyed (Modified_Time) page after the first, with the page's index. */
  beforeKeyedPage: ((n: number) => void) | null = null;
  private keyed = 0;
  nextId = BASE + 1_000_000n;

  put(id: string, sec: number) {
    this.recs.set(id, { id, sec });
  }
  /** A save now: the record moves to the wall clock's second. */
  save(id: string) {
    this.put(id, this.clock);
  }
  insert(id?: string): string {
    const nid = id ?? String(this.nextId++);
    this.put(nid, this.clock);
    return nid;
  }

  private row(r: Rec): Record<string, unknown> {
    return {
      id: r.id,
      Name: `Run ${r.id}`,
      Linked_Original_Artwork: null,
      Run_Role: "Main",
      Main_Print_Run: null,
      Edition_Type: "Numbered",
      Total_Edition_Quantity: 10,
      Collector_Allocation: 4,
      Artist_Allocation: 4,
      LAX_Allocation: 2,
      Print_Size: "A3",
      Print_Paper: "COT",
      Frames_Offered: [],
      Base_Price: 100,
      Modified_Time: zohoTime(r.sec),
    };
  }

  async queryCoql(q: string): Promise<CrmCoqlPage> {
    this.queries.push(q);
    this.credits -= 1;
    const m =
      /^select .+? from (\w+) where (.+?)(?: order by (.+?))? limit (?:(\d+), )?(\d+)$/.exec(q);
    if (!m) throw new Error(`fake zoho: cannot parse ${q}`);
    const [, module = "", where = "", order, offsetRaw, limitRaw = "0"] = m;
    const offset = Number(offsetRaw ?? 0);
    const limit = Number(limitRaw);
    if (module === "Artists" || module === "Products") return { rows: [], moreRecords: false };
    if (module !== "Print_Products") throw new Error(`fake zoho: module ${module}`);
    if (limit > 200) throw new Error("fake zoho: limit over 200");
    if (offset > 0) throw new Error("fake zoho: an offset was used on Print_Products");

    let pred: (r: Rec) => boolean;
    const gtId = (a: string, b: string) => (this.idGt === "bigint" ? BigInt(a) > BigInt(b) : a > b);
    const from = /^Modified_Time >= '(.+?)'$/.exec(where);
    const keyed =
      /^\(Modified_Time > '(.+?)' or \(Modified_Time = '(.+?)' and id > '(\d+)'\)\)$/.exec(where);
    const byId = /^id = '(\d+)'$/.exec(where);
    if (from) {
      const t = secOf(from[1] as string);
      pred = (r) => r.sec >= t;
    } else if (keyed) {
      const t = secOf(keyed[1] as string);
      expect(secOf(keyed[2] as string)).toBe(t);
      const id = keyed[3] as string;
      pred = (r) => r.sec > t || (r.sec === t && gtId(r.id, id));
    } else if (byId) {
      const id = byId[1];
      pred = (r) => r.id === id;
    } else if (where === "id is not null") {
      pred = () => true;
    } else if (/^Linked_Original_Artwork = /.test(where)) {
      pred = () => false;
    } else throw new Error(`fake zoho: where ${where}`);

    const rows = [...this.recs.values()].filter(pred);
    if (order !== undefined) {
      expect(order).toBe("Modified_Time asc, id asc");
      rows.sort(
        (a, b) =>
          a.sec - b.sec || (BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0),
      );
      if (/^Modified_Time >= /.test(where)) this.keyed = 0;
      else {
        this.keyed += 1;
      }
    }
    const pageRows = rows.slice(offset, offset + limit);
    return { rows: pageRows.map((r) => this.row(r)), moreRecords: rows.length > offset + limit };
  }

  /** Wraps the COQL so a hook runs before each keyed page after the first. */
  hooked(): CrmCoqlQuery {
    let n = 0;
    return {
      queryCoql: async (q: string) => {
        if (/\(Modified_Time > /.test(q)) {
          n += 1;
          this.beforeKeyedPage?.(n);
        }
        return this.queryCoql(q);
      },
    };
  }
}

const id = (n: number | bigint) => String(BASE + BigInt(n));

async function readAll(sim: ZohoSim, since: Date | null, coql: CrmCoqlQuery = sim.hooked()) {
  const reader = new CoqlZohoCatalogueMasterReader(coql);
  const versions: string[] = [];
  for await (const page of reader.printRunsModifiedSince(since)) {
    for (const r of page) versions.push(`${r.id}@${(r.modifiedAt as Date).getTime() / 1000}`);
  }
  return versions;
}

// ---------------------------------------------------------------- reader

describe("recheck 2: keyset reader against Zoho COQL semantics", () => {
  it("R1: 450 records in one second plus 30 later, read from the start: each once, in order", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 450; n += 1) sim.put(id(n), S0);
    for (let n = 450; n < 480; n += 1) sim.put(id(n), S0 + 1 + (n % 3));
    const versions = await readAll(sim, null);
    expect(versions).toHaveLength(480);
    expect(new Set(versions).size).toBe(480);
    expect(sim.queries.every((q) => q.endsWith("limit 0, 200"))).toBe(true);
    // The boundary records after each page of the shared second are there.
    expect(versions).toContain(`${id(200)}@${S0}`);
    expect(versions).toContain(`${id(400)}@${S0}`);
  });

  it("R2: ids of mixed length (18 and 19 digits) in one second page by number", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 250; n += 1) sim.put(String(900_000_000_000_000_000n + BigInt(n)), S0);
    for (let n = 0; n < 250; n += 1) sim.put(id(n), S0);
    const versions = await readAll(sim, null);
    expect(new Set(versions).size).toBe(500);
  });

  it("R3: saves, inserts and deletes between every page; nothing present for the whole pass is missed", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 450; n += 1) sim.put(id(n), S0);
    for (let n = 450; n < 600; n += 1) sim.put(id(n), S0 + 1 + (n % 5));
    sim.clock = S0 + 10;
    const deleted = new Set<string>();
    const highInserts: string[] = [];
    const resavedAhead: string[] = [];
    const resavedBehind: string[] = [];
    sim.beforeKeyedPage = (k) => {
      // An already-read record saved (moves to now), a not-yet-read one saved, one deleted,
      // and a new record inserted (Zoho ids grow, so its id is above every other).
      resavedBehind.push(id(k));
      sim.save(id(k));
      resavedAhead.push(id(440 - k));
      sim.save(id(440 - k));
      deleted.add(id(300 + k));
      sim.recs.delete(id(300 + k));
      highInserts.push(sim.insert());
      sim.clock += 1;
    };
    const versions = await readAll(sim, null);
    const ids = new Set(versions.map((v) => v.split("@")[0]));
    for (let n = 0; n < 600; n += 1) {
      if (!deleted.has(id(n))) expect(ids.has(id(n)), id(n)).toBe(true);
    }
    for (const i of highInserts) expect(ids.has(i)).toBe(true);
    // Every final version is read, and no version twice.
    for (const r of sim.recs.values()) expect(versions).toContain(`${r.id}@${r.sec}`);
    expect(new Set(versions).size).toBe(versions.length);
    expect(resavedAhead.length).toBeGreaterThan(0);
  });

  it("R4: a record saved in the cursor's own second with a lower id is not read in this pass (by design)", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 450; n += 1) sim.put(id(n), S0);
    sim.clock = S0; // the pass is reading the live second
    let lateLowId = "";
    sim.beforeKeyedPage = (k) => {
      if (k === 1) {
        // An older record (lower id than the cursor) saved in the live second lands behind it.
        lateLowId = String(BASE - 7n);
        sim.put(lateLowId, S0);
      }
    };
    const versions = await readAll(sim, null);
    expect(versions.some((v) => v.startsWith(`${lateLowId}@`))).toBe(false);
  });

  it("R5: if Zoho compared `id > '<x>'` as text while ordering by number, mixed-length ids would be skipped (documents the assumption)", async () => {
    const sim = new ZohoSim();
    sim.idGt = "string";
    // 18-digit ids sort before 19-digit ones by number, but "9..." > "4..." as text.
    for (let n = 0; n < 250; n += 1) sim.put(String(900_000_000_000_000_000n + BigInt(n)), S0);
    for (let n = 0; n < 150; n += 1) sim.put(id(n), S0);
    let outcome: string;
    try {
      const versions = await readAll(sim, null);
      outcome = `read ${new Set(versions).size} of 400`;
    } catch (e) {
      outcome = (e as Error).message;
    }
    // Page 1 ends on an 18-digit id "9..."; as text every 19-digit "47..." id is below it, so
    // page 2 returns the last 50 18-digit ids and stops: all 150 19-digit ids are skipped.
    expect(outcome).toBe("read 250 of 400");
  });

  it("R6: an id answered as a JSON number past 2^53 would corrupt the cursor (Zoho answers ids as strings)", () => {
    const raw = JSON.parse(`{"id": ${id(123)}}`) as { id: number };
    expect(String(raw.id)).not.toBe(id(123));
  });
});

// ---------------------------------------------------------------- service

type LedgerRow = {
  assessedModifiedAt: Date | null;
  lastSeenAt: Date;
  goneAt: Date | null;
  facts: ZohoCatalogueRecordFacts;
};

class Store
  implements IZohoCatalogueSyncReport, IZohoCatalogueSyncWatermark, IZohoCatalogueSyncRecordLedger
{
  readonly ledger = new Map<string, LedgerRow>();
  readonly outcomes: (ZohoCatalogueOutcomeInput & { runId: string })[] = [];
  readonly runs = new Map<string, ZohoCatalogueRunStart & Partial<ZohoCatalogueRunEnd>>();
  /** Products is empty in the fake Zoho, so its watermark is seeded (an empty module never sets one). */
  readonly marks = new Map<string, Date>([["Products", new Date((S0 - 86_400 * 30) * 1000)]]);
  async get(module: ZohoCatalogueModule) {
    return this.marks.get(module) ?? null;
  }
  async advance(module: ZohoCatalogueModule, _m: "dry_run", to: Date) {
    const now = this.marks.get(module);
    if (!now || to > now) this.marks.set(module, to);
  }
  async record(runId: string, _m: "dry_run", outcomes: readonly ZohoCatalogueOutcomeInput[]) {
    for (const o of outcomes) this.outcomes.push({ ...o, runId });
  }
  async summarise() {
    return { create: 0, update: 0, unchanged: 0, hold: 0, skipped: 0, stale: 0 };
  }
  async listForRun(): Promise<ZohoCatalogueOutcome[]> {
    return [];
  }
  async startRun(run: ZohoCatalogueRunStart) {
    this.runs.set(run.runId, run);
  }
  async finishRun(runId: string, end: ZohoCatalogueRunEnd) {
    this.runs.set(runId, { ...(this.runs.get(runId) as ZohoCatalogueRunStart), ...end });
  }
  async lastFinishedIncrementalAt() {
    return null;
  }
  async passFigures() {
    const e = () => ({ create: 0, update: 0, unchanged: 0, hold: 0, skipped: 0, stale: 0 });
    return { byModule: { Products: e(), Print_Products: e() }, oldestHoldAt: null };
  }
  async purgeExpired() {
    return { outcomes: 0, runs: 0 };
  }
  async find(_m: "dry_run", module: ZohoCatalogueModule, rid: string) {
    const row = this.ledger.get(`${module}|${rid}`);
    return row ? { zohoRecordId: rid, facts: row.facts, goneAt: row.goneAt } : null;
  }
  async assessedVersions(_m: "dry_run", module: ZohoCatalogueModule, ids: readonly string[]) {
    const found = new Map<string, Date>();
    for (const i of ids) {
      const at = this.ledger.get(`${module}|${i}`)?.assessedModifiedAt;
      if (at) found.set(i, at);
    }
    return found;
  }
  async markSeen(_m: "dry_run", records: readonly ZohoCatalogueSeenRecord[], now: Date) {
    for (const r of records) {
      const key = `${r.module}|${r.zohoRecordId}`;
      const prev = this.ledger.get(key);
      const a = prev?.assessedModifiedAt ?? null;
      const b = r.assessedModifiedAt;
      this.ledger.set(key, {
        assessedModifiedAt: !a ? b : !b || a > b ? a : b,
        lastSeenAt: prev && prev.lastSeenAt > now ? prev.lastSeenAt : now,
        goneAt: null,
        facts: r.facts,
      });
    }
  }
  async notSeenSince(
    _m: "dry_run",
    module: ZohoCatalogueModule,
    since: Date,
    page: ZohoCatalogueUnseenPage,
  ) {
    return [...this.ledger.entries()]
      .filter(([k]) => k.startsWith(`${module}|`))
      .map(([k, row]) => ({ rid: k.slice(module.length + 1), row }))
      .filter(
        ({ rid, row }) =>
          row.lastSeenAt < since &&
          (row.goneAt !== null) === page.gone &&
          (page.afterId === null || rid > page.afterId),
      )
      .sort((a, b) => (a.rid < b.rid ? -1 : a.rid > b.rid ? 1 : 0))
      .slice(0, page.limit)
      .map(({ rid, row }) => ({ zohoRecordId: rid, facts: row.facts, goneAt: row.goneAt }));
  }
  async markGone(_m: "dry_run", module: ZohoCatalogueModule, ids: readonly string[], now: Date) {
    for (const i of ids) {
      const row = this.ledger.get(`${module}|${i}`);
      if (row) row.goneAt ??= now;
    }
  }
}

function service(sim: ZohoSim, store: Store, floor = 0) {
  const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
  const svc = new ZohoCatalogueSyncService({
    mode: "dry_run",
    allowlist: new Set(),
    reader: new CoqlZohoCatalogueMasterReader(sim.hooked(), () => sim.clock * 1000),
    register: {
      findById: async () => null,
      findByZohoProductId: async () => null,
      findByStockCode: async () => null,
      highestStockNumber: async () => null,
    },
    shop: { listingFor: async () => null, sales: async () => NO_SALES },
    registry: { read: async () => ({ artists: [], collections: [], makers: [] }) },
    report: store,
    watermark: store,
    ledger: store,
    creditsRemaining: () => sim.credits,
    creditFloor: { floor, allowance: 50_000, percent: 0 },
    log,
    now: () => new Date(sim.clock * 1000),
  });
  return { svc, log };
}

/** (id@second) of every version assessed by Print_Products passes, per run kind. */
function assessed(store: Store, kind: "nightly" | "incremental") {
  return store.outcomes
    .filter((o) => o.runId.startsWith(kind) && o.module === "Print_Products" && o.zohoModifiedAt)
    .map((o) => `${o.zohoRecordId}@${(o.zohoModifiedAt as Date).getTime() / 1000}`);
}

function finalVersionsAssessed(sim: ZohoSim, store: Store) {
  const missing: string[] = [];
  for (const r of sim.recs.values()) {
    const at = store.ledger.get(`Print_Products|${r.id}`)?.assessedModifiedAt;
    if (!at || at.getTime() / 1000 < r.sec) missing.push(`${r.id}@${r.sec}`);
  }
  return missing;
}

describe("recheck 2: the service over the keyset reader", () => {
  it("S1: nightly at the live edge with 450 in one second and saves behind the cursor; the next incremental assesses every final version, none twice", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 1_000; n += 1) sim.put(id(n), S0 - 86_400 + n);
    for (let n = 1_000; n < 1_450; n += 1) sim.put(id(n), S0); // a mass update in this second
    sim.clock = S0;
    const store = new Store();
    const { svc } = service(sim, store);
    sim.beforeKeyedPage = (k) => {
      // While the pass reads second S0: an older record (low id) is saved in S0, behind the
      // cursor once it is inside S0; a record just read is saved again a second later.
      if (k >= 5) {
        sim.save(id(k)); // low id, stamped S0 while the clock is at S0
        sim.clock = S0 + (k >= 7 ? 1 : 0);
        sim.save(id(1_000 + k));
      }
    };
    expect(await svc.runNightly()).toMatchObject({ status: "finished" });
    const missedByNightly = finalVersionsAssessed(sim, store);
    expect(missedByNightly.length).toBeGreaterThan(0); // the tie behind the cursor (R4)

    sim.beforeKeyedPage = null;
    sim.clock = S0 + 15 * 60;
    expect(await svc.runIncremental()).toMatchObject({ status: "finished" });
    expect(finalVersionsAssessed(sim, store)).toEqual([]);
    const inc = assessed(store, "incremental");
    expect(new Set(inc).size).toBe(inc.length);
    // Nothing the nightly already assessed is assessed again by the incremental.
    const nightly = new Set(assessed(store, "nightly"));
    expect(inc.filter((v) => nightly.has(v))).toEqual([]);
  });

  it("S2: a pass that chases saves for more than the overlap moves the watermark past a tie it missed; only the next nightly assesses it", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 450; n += 1) sim.put(id(n), S0);
    sim.clock = S0;
    const store = new Store();
    const { svc } = service(sim, store);
    let lowSaved = "";
    sim.beforeKeyedPage = (k) => {
      if (k === 1) {
        // An older record (lower id) saved in the live second S0, behind the cursor.
        lowSaved = String(BASE - 5n);
        sim.put(lowSaved, S0);
      }
      // A long mass update: >200 saves between pages, each page 30 seconds later.
      if (k <= 14) {
        sim.clock += 30;
        for (let j = 0; j < 210; j += 1) sim.insert();
      }
    };
    expect(await svc.runNightly()).toMatchObject({ status: "finished" });
    const mark = store.marks.get("Print_Products") as Date;
    expect(mark.getTime() / 1000 - S0).toBeGreaterThan(CATALOGUE_WATERMARK_OVERLAP_MS / 1000);

    sim.beforeKeyedPage = null;
    for (let i = 1; i <= 4; i += 1) {
      sim.clock = S0 + 600 + i * 15 * 60;
      expect(await svc.runIncremental()).toMatchObject({ status: "finished" });
    }
    // The record saved in S0 behind the cursor is still not assessed after four checks.
    expect(finalVersionsAssessed(sim, store)).toEqual([`${lowSaved}@${S0}`]);

    sim.clock = S0 + 86_400;
    await svc.runNightly();
    expect(finalVersionsAssessed(sim, store)).toEqual([]);
  });

  it("S3: the credit floor stops the first nightly inside a 450-record second; incrementals finish it, no version assessed twice by them", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 300; n += 1) sim.put(id(n), S0 - 3_600 + n);
    for (let n = 300; n < 750; n += 1) sim.put(id(n), S0 - 60);
    for (let n = 750; n < 800; n += 1) sim.put(id(n), S0 - 30 + (n % 7));
    sim.clock = S0;
    const store = new Store();
    const { svc } = service(sim, store, 999_000);
    sim.credits = 999_004; // the probe, Products and two pages, then below the floor
    expect(await svc.runNightly()).toMatchObject({ status: "stopped_credit_floor" });
    const afterStop = finalVersionsAssessed(sim, store).length;
    expect(afterStop).toBeGreaterThan(0);
    expect(store.marks.get("Print_Products")).toBeDefined();

    sim.credits = 10_000_000;
    // Records saved while the pass was stopped, including one in the stopped second.
    sim.clock = S0 + 60;
    sim.save(id(10));
    sim.save(id(700));
    sim.clock = S0 + 900;
    expect(await svc.runIncremental()).toMatchObject({ status: "finished" });
    expect(finalVersionsAssessed(sim, store)).toEqual([]);

    sim.clock = S0 + 1_800;
    await svc.runIncremental();
    const inc = assessed(store, "incremental");
    expect(new Set(inc).size).toBe(inc.length);
  });

  it("S4: the credit floor stops an incremental mid-second; the next one resumes with nothing missed or repeated", async () => {
    const sim = new ZohoSim();
    for (let n = 0; n < 10; n += 1) sim.put(id(n), S0 - 7_200 + n);
    sim.clock = S0 - 3_600;
    const store = new Store();
    const { svc } = service(sim, store, 999_000);
    sim.credits = 10_000_000;
    await svc.runNightly();
    // 650 saved in one second after the nightly.
    for (let n = 10; n < 660; n += 1) sim.put(id(n), S0);
    sim.clock = S0 + 120;
    sim.credits = 999_003; // probe, Products, one page of Print_Products
    expect(await svc.runIncremental()).toMatchObject({ status: "stopped_credit_floor" });
    expect(finalVersionsAssessed(sim, store).length).toBeGreaterThan(0);
    sim.credits = 10_000_000;
    sim.clock = S0 + 1_020;
    expect(await svc.runIncremental()).toMatchObject({ status: "finished" });
    expect(finalVersionsAssessed(sim, store)).toEqual([]);
    const inc = assessed(store, "incremental");
    expect(new Set(inc).size).toBe(inc.length);
  });
});

// ---------------------------------------------------------------- deletions

describe("recheck 2: deletion detection past 200 deletions", () => {
  it("D1: 650 deletions (plus a new low-id one on each of three nights, and a credit-floor stop on night 2) are all confirmed over the nights, each once, at most 200 Zoho reads a night", async () => {
    const sim = new ZohoSim();
    const store = new Store();
    // 700 runs; the first nightly sees them all.
    for (let n = 0; n < 700; n += 1) sim.put(id(1_000 + n), S0 - 86_400 + n);
    sim.clock = S0;
    const day = (d: number) => S0 + d * 86_400;
    const svcFor = (floor = 0) => service(sim, store, floor);
    await svcFor().svc.runNightly();
    expect(store.ledger.size).toBe(700);

    // 650 deleted in Zoho.
    const deleted: string[] = [];
    for (let n = 0; n < 650; n += 1) {
      deleted.push(id(1_000 + n));
      sim.recs.delete(id(1_000 + n));
    }
    const asked = new Map<string, number>();
    const warned: boolean[] = [];
    const extra: string[] = [];
    for (let d = 1; d <= 6; d += 1) {
      sim.clock = day(d);
      // Each night before the pass: a run seen last night is deleted; it has the lowest id.
      if (d <= 3) {
        const low = id(100 + d);
        sim.put(low, day(d) - 3_600);
      }
      const { svc, log } = svcFor(d === 2 ? 999_000 : 0);
      sim.credits = d === 2 ? 1_000_000 + 0 : 10_000_000;
      const before = sim.queries.length;
      if (d === 2) {
        // Stop after 50 confirmations on night 2.
        const q0 = sim.queries.length;
        const orig = sim.queryCoql.bind(sim);
        let confirmations = 0;
        sim.queryCoql = async (q: string) => {
          if (/where id = /.test(q)) {
            confirmations += 1;
            if (confirmations === 50) sim.credits = 998_000;
          }
          return orig(q);
        };
        expect(await svc.runNightly()).toMatchObject({ status: "stopped_credit_floor" });
        sim.queryCoql = orig;
        const goneSoFar = [...store.ledger.values()].filter((r) => r.goneAt).length;
        expect(goneSoFar).toBe(200 + 50);
        expect(sim.queries.length).toBeGreaterThan(q0);
      } else {
        await svc.runNightly();
      }
      const byId = sim.queries.slice(before).filter((q) => /where id = '\d+' limit 1$/.test(q));
      expect(byId.length).toBeLessThanOrEqual(DELETED_RUN_CHECK_LIMIT);
      for (const q of byId) {
        const rid = /id = '(\d+)'/.exec(q)?.[1] as string;
        asked.set(rid, (asked.get(rid) ?? 0) + 1);
      }
      warned.push(
        log.warn.mock.calls.some(
          ([f]) => (f as { alert?: string }).alert === "zoho_catalogue_deleted_backlog",
        ),
      );
      // Delete the low-id run seen tonight, so tomorrow it is missing.
      if (d <= 3) {
        const low = id(100 + d);
        sim.recs.delete(low);
        extra.push(low);
      }
    }
    for (const rid of [...deleted, ...extra]) {
      expect(store.ledger.get(`Print_Products|${rid}`)?.goneAt, rid).not.toBeNull();
      expect(asked.get(rid), rid).toBe(1);
    }
    // Reported once each as not found (no sales, so no holds every night).
    const notFound = store.outcomes.filter((o) => o.reason === "not_found_in_zoho");
    expect(notFound).toHaveLength(deleted.length + extra.length);
    expect(new Set(notFound.map((o) => o.zohoRecordId)).size).toBe(notFound.length);
    // Runs still in Zoho were never marked gone.
    for (const r of sim.recs.values()) {
      expect(store.ledger.get(`Print_Products|${r.id}`)?.goneAt ?? null).toBeNull();
    }
    // 650 + 3: night1 200 (backlog), night2 stops at 50 (stopped, so no backlog alert), night3
    // 200, night4 200, night5 the last 3, night6 nothing.
    expect(warned).toEqual([true, false, true, true, false, false]);
  });
});
