import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAdminHomeMetricsReader } from "./drizzle-admin-home-metrics.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const at = (iso: string) => new Date(iso);
/** A quiet year far ahead, so no real rows share the range. All writes are rolled back. */
const RANGE = { start: at("2034-07-01T00:00:00Z"), end: at("2034-08-01T00:00:00Z") };
const DEPARTMENTS = ["paintings", "watches-clocks"] as const;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function inRolledBackTx(
  body: (world: World, reader: DrizzleAdminHomeMetricsReader) => Promise<void>,
) {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const rollback = new Error("rollback_home_atg_test");
  try {
    await db.transaction(async (tx) => {
      const reader = new DrizzleAdminHomeMetricsReader(tx as unknown as Database, DEPARTMENTS);
      await body(await world(tx), reader);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

type AtgLot = { sold: boolean; hammer?: number; status?: string; end?: string };
type World = Awaited<ReturnType<typeof world>>;

async function world(tx: Tx) {
  const run = async (q: ReturnType<typeof sql>) => {
    const res = await tx.execute(q);
    return (Array.isArray(res) ? res : ((res as { rows?: unknown[] }).rows ?? [])) as Record<
      string,
      unknown
    >[];
  };
  const tag = randomUUID().slice(0, 8);
  const user = `atg-home-${tag}`;
  await run(sql`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
    VALUES (${user}, ${user}, ${`${user}@integration.test`}, true, now(), now())`);
  const entity = async (name: string) => {
    const id = randomUUID();
    await run(sql`INSERT INTO legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      VALUES (${id}, ${`${name}-${tag}`}, 'organisation', 'gallery', ${user}, 'approved')`);
    return id;
  };
  const seller = await entity("seller");
  const buyer = await entity("buyer");
  const category = async (slug: string) => {
    const [row] = await run(sql`INSERT INTO category (name, slug) VALUES (${slug}, ${slug})
      ON CONFLICT (slug) DO UPDATE SET name = category.name RETURNING id`);
    return String(row?.id);
  };
  const paintings = await category("paintings");
  const watches = await category("watches-clocks");

  const sale = async (input: {
    title: string;
    status?: "ended" | "draft";
    end: string;
    cat?: string;
    isTest?: boolean;
    deleted?: boolean;
  }) => {
    const id = randomUUID();
    const end = at(input.end);
    await run(sql`INSERT INTO sale (id, title, start_time, end_time, created_by_legal_entity_id, status, is_test, deleted_at)
      VALUES (${id}, ${`${input.title}-${tag}`}, ${new Date(end.getTime() - 86_400_000)}, ${end}, ${seller},
        ${input.status ?? "draft"}, ${input.isTest ?? false}, ${input.deleted ? at("2034-06-01T00:00:00Z") : null})`);
    await run(
      sql`INSERT INTO sale_categories (sale_id, category_id) VALUES (${id}, ${input.cat ?? paintings})`,
    );
    return id;
  };
  const lot = async (input: {
    saleId: string;
    status: "ended" | "draft";
    winner: boolean;
    price: number;
    end: string;
    cat?: string;
  }) => {
    const id = randomUUID();
    const end = at(input.end);
    await run(sql`INSERT INTO lot (id, title, auction_type, starting_price, current_price, start_time, end_time,
        seller_legal_entity_id, status, winner_id, sale_id)
      VALUES (${id}, ${`lot-${tag}`}, 'english', 1, ${input.price}, ${new Date(end.getTime() - 86_400_000)}, ${end},
        ${seller}, ${input.status}, ${input.winner ? user : null}, ${input.saleId})`);
    await run(
      sql`INSERT INTO lot_categories (lot_id, category_id) VALUES (${id}, ${input.cat ?? paintings})`,
    );
    return id;
  };
  /** An ATG sale: LAX 'draft', lots with no winner, results only on the link tables. */
  const atgSale = async (input: {
    title: string;
    end: string;
    remoteStatus?: string;
    closedAt?: string | null;
    remoteEndsAt?: string | null;
    distribution?: "public_marketplace" | "private_test";
    isTest?: boolean;
    deleted?: boolean;
    cat?: string;
    lots: AtgLot[];
  }) => {
    const saleId = await sale({
      title: input.title,
      end: input.end,
      ...(input.cat ? { cat: input.cat } : {}),
      ...(input.isTest ? { isTest: true } : {}),
      ...(input.deleted ? { deleted: true } : {}),
    });
    await run(sql`INSERT INTO atg_auction_link (sale_id, remote_status, closed_at, remote_ends_at, distribution)
      VALUES (${saleId}, ${input.remoteStatus ?? "closed"},
        ${input.closedAt ? at(input.closedAt) : null}, ${input.remoteEndsAt ? at(input.remoteEndsAt) : null},
        ${input.distribution ?? "public_marketplace"})`);
    const lotIds: string[] = [];
    for (const l of input.lots) {
      const lotId = await lot({
        saleId,
        status: "draft",
        winner: false,
        price: 1,
        end: l.end ?? input.end,
        ...(input.cat ? { cat: input.cat } : {}),
      });
      await run(sql`INSERT INTO atg_lot_link (lot_id, sale_id, atg_lot_id, sold, hammer_price, status)
        VALUES (${lotId}, ${saleId}, ${randomUUID()}, ${l.sold}, ${l.hammer ?? null}, ${l.status ?? (l.sold ? "4" : "2")})`);
      lotIds.push(lotId);
    }
    return { saleId, lotIds };
  };
  const invoice = async (lotId: string, pence: number, raisedAt: string) => {
    await run(sql`INSERT INTO bid_invoice (lot_id, buyer_legal_entity_id, seller_legal_entity_id, total_pence, raised_at, due_at)
      VALUES (${lotId}, ${buyer}, ${seller}, ${pence}, ${at(raisedAt)}, ${at(raisedAt)})`);
  };
  return { run, tag, sale, lot, atgSale, invoice, paintings, watches };
}

const totals = async (
  reader: DrizzleAdminHomeMetricsReader,
  kind: "lots_sold" | "lots_closed" | "sales_closed",
  range = RANGE,
) => {
  const rows = await reader.flow({ kind, range, grain: "day", department: null });
  return {
    n: rows.reduce((t, r) => t + r.n, 0),
    total: rows.reduce((t, r) => t + r.total, 0),
    rows,
  };
};

describe.skipIf(!HAS_DB)("home metrics reader: ATG results (integration)", () => {
  it("an ATG-only period shows hammer, sold and closed lots, and the closed sale", async () => {
    await inRolledBackTx(async (w, reader) => {
      const atg = await w.atgSale({
        title: "ATG only",
        end: "2034-07-10T17:00:00Z",
        closedAt: "2034-07-10T18:00:00Z",
        lots: [{ sold: true, hammer: 1200.5 }, { sold: true, hammer: 300 }, { sold: false }],
      });

      expect(await totals(reader, "lots_sold")).toMatchObject({ n: 2, total: 150_050 });
      expect((await totals(reader, "lots_closed")).n).toBe(3);
      expect((await totals(reader, "sales_closed")).n).toBe(1);

      const sales = await reader.closedSales({
        department: null,
        departments: DEPARTMENTS,
        limit: 50,
      });
      const mine = sales.find((s) => s.id === atg.saleId);
      expect(mine).toMatchObject({ platform: "atg", department: "paintings" });
      expect(mine?.endedAt.toISOString()).toBe("2034-07-10T17:00:00.000Z");

      const [result] = await reader.lotResultsBySale([atg.saleId]);
      expect(result).toEqual({
        saleId: atg.saleId,
        closedLots: 3,
        soldLots: 2,
        hammerPence: 150_050,
        bids: 0,
        bidLots: 0,
      });

      const depts = await reader.departmentResults({ range: RANGE, departments: DEPARTMENTS });
      expect(depts.find((d) => d.department === "paintings")).toMatchObject({
        closedLots: 3,
        soldLots: 2,
        bids: 0,
        // No LAX lot drew bids, so bids per lot stays unknown rather than 0.
        bidLots: 0,
      });
      expect(await reader.atgSalesClosed({ range: RANGE, department: null })).toBe(1);
      expect(await reader.atgSalesClosed({ range: RANGE, department: "watches-clocks" })).toBe(0);

      const pipeline = await reader.pipeline(RANGE);
      expect(pipeline).toMatchObject({ atgSalesClosed: 1, laxSalesClosed: 0, invoicedPence: 0 });
    });
  });

  it("a mixed period adds LAX and ATG results", async () => {
    await inRolledBackTx(async (w, reader) => {
      const laxSale = await w.sale({ title: "LAX", status: "ended", end: "2034-07-12T17:00:00Z" });
      await w.lot({
        saleId: laxSale,
        status: "ended",
        winner: true,
        price: 500,
        end: "2034-07-12T17:00:00Z",
      });
      await w.lot({
        saleId: laxSale,
        status: "ended",
        winner: false,
        price: 10,
        end: "2034-07-12T17:00:00Z",
      });
      const atg = await w.atgSale({
        title: "ATG",
        end: "2034-07-20T17:00:00Z",
        closedAt: "2034-07-20T18:00:00Z",
        cat: w.watches,
        lots: [{ sold: true, hammer: 250 }],
      });

      expect(await totals(reader, "lots_sold")).toMatchObject({ n: 2, total: 50_000 + 25_000 });
      expect((await totals(reader, "lots_closed")).n).toBe(3);
      expect((await totals(reader, "sales_closed")).n).toBe(2);

      const sales = await reader.closedSales({
        department: null,
        departments: DEPARTMENTS,
        limit: 50,
      });
      const ours = sales.filter((s) => [laxSale, atg.saleId].includes(s.id));
      expect(ours.map((s) => [s.id, s.platform])).toEqual([
        [atg.saleId, "atg"],
        [laxSale, "lax"],
      ]);

      const perDepartment = await reader.closedSalesPerDepartment({
        departments: DEPARTMENTS,
        perDepartment: 1,
      });
      expect(perDepartment.find((s) => s.id === atg.saleId)?.department).toBe("watches-clocks");

      const watches = await reader.flow({
        kind: "lots_sold",
        range: RANGE,
        grain: "day",
        department: "watches-clocks",
      });
      expect(watches.reduce((t, r) => t + r.total, 0)).toBe(25_000);

      const depts = await reader.departmentResultsForSales({
        saleIds: [laxSale, atg.saleId],
        departments: DEPARTMENTS,
      });
      expect(depts.find((d) => d.department === "paintings")).toMatchObject({
        closedLots: 2,
        soldLots: 1,
        bidLots: 2,
      });
      expect(depts.find((d) => d.department === "watches-clocks")).toMatchObject({
        closedLots: 1,
        soldLots: 1,
        bidLots: 0,
      });

      expect(await reader.pipeline(RANGE)).toMatchObject({ laxSalesClosed: 1, atgSalesClosed: 1 });
    });
  });

  it("leaves out test and deleted sales and auctions that have not closed", async () => {
    await inRolledBackTx(async (w, reader) => {
      const lots = [{ sold: true, hammer: 100 }];
      await w.atgSale({ title: "test", end: "2034-07-10T17:00:00Z", isTest: true, lots });
      await w.atgSale({ title: "deleted", end: "2034-07-10T17:00:00Z", deleted: true, lots });
      await w.atgSale({
        title: "live",
        end: "2034-07-10T17:00:00Z",
        remoteStatus: "published",
        lots,
      });

      expect((await totals(reader, "lots_sold")).n).toBe(0);
      expect((await totals(reader, "lots_closed")).n).toBe(0);
      expect((await totals(reader, "sales_closed")).n).toBe(0);
      expect(await reader.atgSalesClosed({ range: RANGE, department: null })).toBe(0);
    });
  });

  it("counts an ATG lot that has not finished as not closed, and a sold flag or sold status as sold", async () => {
    await inRolledBackTx(async (w, reader) => {
      await w.atgSale({
        title: "mixed outcomes",
        end: "2034-07-10T17:00:00Z",
        lots: [
          { sold: false, status: "1" }, // offered: still open
          { sold: true, hammer: 10, status: "1" }, // sold flag wins
          { sold: false, hammer: 20, status: "4" }, // sold status wins
          { sold: false, status: "2" }, // not sold
        ],
      });
      expect(await totals(reader, "lots_closed")).toMatchObject({ n: 3 });
      expect(await totals(reader, "lots_sold")).toMatchObject({ n: 2, total: 3_000 });
    });
  });

  it("dates the result by remote_ends_at, else the last lot end, else closed_at", async () => {
    await inRolledBackTx(async (w, reader) => {
      const lots = [{ sold: true, hammer: 100 }];
      await w.atgSale({
        title: "a",
        end: "2034-07-03T12:00:00Z",
        closedAt: "2034-07-21T12:00:00Z",
        remoteEndsAt: "2034-07-09T12:00:00Z",
        lots,
      });
      await w.atgSale({
        title: "b",
        end: "2034-07-03T12:00:00Z",
        closedAt: "2034-07-21T12:00:00Z",
        lots: [
          { sold: true, hammer: 100, end: "2034-07-04T12:00:00Z" },
          { sold: false, end: "2034-07-05T12:00:00Z" },
        ],
      });
      const days = (await totals(reader, "lots_sold")).rows.map((r) => r.bucket);
      expect(days).toEqual(["2034-07-05", "2034-07-09"]);
    });
  });

  it("leaves out private_test ATG auctions", async () => {
    await inRolledBackTx(async (w, reader) => {
      const lots = [{ sold: true, hammer: 100 }];
      await w.atgSale({
        title: "private",
        end: "2034-07-10T17:00:00Z",
        distribution: "private_test",
        lots,
      });
      await w.atgSale({ title: "public", end: "2034-07-10T17:00:00Z", lots });

      expect(await totals(reader, "lots_sold")).toMatchObject({ n: 1, total: 10_000 });
      expect((await totals(reader, "lots_closed")).n).toBe(1);
      expect((await totals(reader, "sales_closed")).n).toBe(1);
      expect(await reader.atgSalesClosed({ range: RANGE, department: null })).toBe(1);
    });
  });

  it("counts a published auction whose end time has passed, without staff pressing Close", async () => {
    await inRolledBackTx(async (w, reader) => {
      const past = { start: at("2020-07-01T00:00:00Z"), end: at("2020-08-01T00:00:00Z") };
      await w.atgSale({
        title: "ended on ATG",
        end: "2020-07-10T17:00:00Z",
        remoteStatus: "published",
        remoteEndsAt: "2020-07-10T17:00:00Z",
        lots: [{ sold: true, hammer: 100 }, { sold: false }],
      });
      await w.atgSale({
        title: "still running",
        end: "2020-07-10T17:00:00Z",
        remoteStatus: "published",
        remoteEndsAt: "2099-07-10T17:00:00Z",
        lots: [{ sold: true, hammer: 100 }],
      });
      expect(await totals(reader, "lots_sold", past)).toMatchObject({ n: 1, total: 10_000 });
      expect((await totals(reader, "lots_closed", past)).n).toBe(2);
      expect((await totals(reader, "sales_closed", past)).n).toBe(1);
      expect(await reader.atgSalesClosed({ range: past, department: null })).toBe(1);
    });
  });

  it("counts a lot once when both the LAX and the ATG path match", async () => {
    await inRolledBackTx(async (w, reader) => {
      // A sale LAX itself ended that also has an ATG link: the LAX path owns it.
      const saleId = await w.sale({ title: "both", status: "ended", end: "2034-07-12T17:00:00Z" });
      const lotId = await w.lot({
        saleId,
        status: "ended",
        winner: true,
        price: 400,
        end: "2034-07-12T17:00:00Z",
      });
      await w.run(
        sql`INSERT INTO atg_auction_link (sale_id, remote_status, closed_at) VALUES (${saleId}, 'closed', ${at("2034-07-12T18:00:00Z")})`,
      );
      await w.run(sql`INSERT INTO atg_lot_link (lot_id, sale_id, atg_lot_id, sold, hammer_price, status)
        VALUES (${lotId}, ${saleId}, ${randomUUID()}, true, 400, '4')`);

      expect(await totals(reader, "lots_sold")).toMatchObject({ n: 1, total: 40_000 });
      expect((await totals(reader, "lots_closed")).n).toBe(1);
      expect((await totals(reader, "sales_closed")).n).toBe(1);
      const sales = await reader.closedSales({
        department: null,
        departments: DEPARTMENTS,
        limit: 50,
      });
      expect(sales.filter((s) => s.id === saleId)).toHaveLength(1);
      expect(await reader.lotResultsBySale([saleId])).toEqual([
        { saleId, closedLots: 1, soldLots: 1, hammerPence: 40_000, bids: 0, bidLots: 1 },
      ]);
      const depts = await reader.departmentResults({ range: RANGE, departments: DEPARTMENTS });
      expect(depts.find((d) => d.department === "paintings")).toMatchObject({
        closedLots: 1,
        soldLots: 1,
      });
      expect(await reader.atgSalesClosed({ range: RANGE, department: null })).toBe(0);
    });
  });

  it("unpaid invoices leave out invoices on test sales", async () => {
    await inRolledBackTx(async (w, reader) => {
      const real = await w.sale({ title: "real", status: "ended", end: "2034-07-01T10:00:00Z" });
      const test = await w.sale({
        title: "test",
        status: "ended",
        end: "2034-07-01T10:00:00Z",
        isTest: true,
      });
      const realLot = await w.lot({
        saleId: real,
        status: "ended",
        winner: true,
        price: 100,
        end: "2034-07-01T10:00:00Z",
      });
      const testLot = await w.lot({
        saleId: test,
        status: "ended",
        winner: true,
        price: 900,
        end: "2034-07-01T10:00:00Z",
      });
      await w.invoice(realLot, 10_000, "2034-07-02T10:00:00Z");
      await w.invoice(testLot, 90_000, "2034-07-02T10:00:00Z");

      const unpaid = await reader.intervals({
        kind: "unpaid_invoices",
        from: at("2034-07-05T00:00:00Z"),
        to: at("2034-07-10T00:00:00Z"),
        department: null,
      });
      const mine = unpaid.filter((i) => i.start.getTime() === at("2034-07-02T10:00:00Z").getTime());
      expect(mine.map((i) => i.amount)).toEqual([10_000]);
    });
  });
});
