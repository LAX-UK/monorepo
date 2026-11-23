import { describe, expect, it, vi } from "vitest";
import type { CrmCoqlPage, CrmCoqlQuery } from "../../crm/crm-gateway.js";
import { CoqlZohoCatalogueMasterReader } from "./zoho-catalogue-master-reader.js";

function fakeCoql(handler: (query: string) => CrmCoqlPage): CrmCoqlQuery & { queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    queryCoql: vi.fn(async (query: string) => {
      queries.push(query);
      return handler(query);
    }),
  };
}

const page = (rows: Record<string, unknown>[], moreRecords = false): CrmCoqlPage => ({
  rows,
  moreRecords,
});

/** A Print_Products row as Zoho's COQL answers it (lookups as objects, a multi-select as a list). */
const runRow = (id: string, modified: string): Record<string, unknown> => ({
  id,
  Name: "Quiet Harbour (prints)",
  Linked_Original_Artwork: { id: "4500000000000000101", name: "Quiet Harbour" },
  Run_Role: "Companion",
  Main_Print_Run: { id: "4600000000000000201" },
  Edition_Type: "Numbered",
  Total_Edition_Quantity: 24,
  Collector_Allocation: 10,
  Artist_Allocation: "10",
  LAX_Allocation: 4,
  Open_Ratio_Collector: null,
  Open_Ratio_Artist: null,
  Open_Ratio_LAX: null,
  Print_Size: "A3",
  Print_Paper: "-None-",
  Frames_Offered: ["UNF", "FRB"],
  Base_Price: 450.5,
  Print_Group_ID: null,
  LAX_Run_Ref: "",
  Modified_Time: modified,
});

describe("CoqlZohoCatalogueMasterReader", () => {
  it("maps a Print_Products row to plain values, prices in pence", async () => {
    const coql = fakeCoql(() => page([runRow("4600000000000000202", "2026-11-23T09:00:00+00:00")]));
    const run = await new CoqlZohoCatalogueMasterReader(coql).fetchPrintRun("4600000000000000202");
    expect(run).toEqual({
      id: "4600000000000000202",
      modifiedAt: new Date("2026-11-23T09:00:00.000Z"),
      name: "Quiet Harbour (prints)",
      linkedOriginalArtwork: "4500000000000000101",
      runRole: "Companion",
      mainPrintRun: "4600000000000000201",
      editionType: "Numbered",
      totalEditionQuantity: 24,
      collectorAllocation: 10,
      artistAllocation: 10,
      laxAllocation: 4,
      openRatioCollector: null,
      openRatioArtist: null,
      openRatioLax: null,
      printSize: "A3",
      printPaper: null,
      framesOffered: ["UNF", "FRB"],
      basePricePence: 45_050,
      printGroupId: null,
      runRef: null,
    });
    expect(coql.queries[0]).toContain("from Print_Products where id = '4600000000000000202'");
  });

  it("returns null for a run Zoho does not have", async () => {
    const coql = fakeCoql(() => page([]));
    expect(await new CoqlZohoCatalogueMasterReader(coql).fetchPrintRun("1")).toBeNull();
  });

  it("reads changed runs by key from the time reached, oldest first, id breaking ties", async () => {
    const coql = fakeCoql((q) =>
      q.includes(">= '2026-11-23T08:45:00+00:00'")
        ? page([runRow("4600000000000000201", "2026-11-23T09:00:00+00:00")], true)
        : page([
            runRow("4600000000000000201", "2026-11-23T09:00:00+00:00"),
            runRow("4600000000000000202", "2026-11-23T09:05:00+00:00"),
          ]),
    );
    const ids: string[][] = [];
    for await (const p of new CoqlZohoCatalogueMasterReader(coql).printRunsModifiedSince(
      new Date("2026-11-23T08:45:00.000Z"),
    )) {
      ids.push(p.map((r) => r.id));
    }
    // The boundary second is read again and its record is returned once.
    expect(ids).toEqual([["4600000000000000201"], ["4600000000000000202"]]);
    expect(coql.queries[0]).toContain(
      "where Modified_Time >= '2026-11-23T08:45:00+00:00' order by Modified_Time asc, id asc limit 0, 200",
    );
    expect(coql.queries[1]).toContain(
      "where Modified_Time >= '2026-11-23T09:00:00+00:00' order by Modified_Time asc, id asc limit 0, 200",
    );
  });

  describe("against a Zoho that changes while it is read", () => {
    type Row = { id: string; at: number };
    const BASE = Date.parse("2026-11-23T09:00:00.000Z");
    const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}+00:00`;

    /** Answers the reader's COQL like Zoho: filter, order by time then id, limit offset, size. */
    function zoho(rows: Row[], onQuery?: (n: number) => void) {
      let n = 0;
      return fakeCoql((q) => {
        onQuery?.(n++);
        const where = /Modified_Time (>=|>|=) '([^']+)'/.exec(q);
        const limit = /limit (\d+), (\d+)/.exec(q);
        if (!where || !limit) throw new Error(`unexpected query ${q}`);
        const [, op, at] = where;
        const t = Date.parse(at as string);
        const matched = rows
          .filter((r) => (op === ">=" ? r.at >= t : op === ">" ? r.at > t : r.at === t))
          .sort((x, y) => x.at - y.at || x.id.localeCompare(y.id));
        const offset = Number(limit[1]);
        const size = Number(limit[2]);
        return page(
          matched.slice(offset, offset + size).map((r) => runRow(r.id, iso(r.at))),
          matched.length > offset + size,
        );
      });
    }

    async function readAll(coql: CrmCoqlQuery, since: Date | null) {
      const read: { id: string; at: number }[] = [];
      for await (const p of new CoqlZohoCatalogueMasterReader(coql).printRunsModifiedSince(since)) {
        for (const r of p) read.push({ id: r.id, at: r.modifiedAt?.getTime() ?? 0 });
      }
      return read;
    }

    const id = (n: number) => `46000000000${String(n).padStart(8, "0")}`;

    it("misses no record when one already read is saved between pages", async () => {
      const rows: Row[] = Array.from({ length: 401 }, (_, n) => ({
        id: id(n),
        at: BASE + n * 1000,
      }));
      const coql = zoho(rows, (n) => {
        // Staff save record #5 after the first page was read.
        if (n === 1) (rows[5] as Row).at = BASE + 10_000_000;
      });
      const read = await readAll(coql, null);
      const ids = new Set(read.map((r) => r.id));
      for (const row of rows) expect(ids.has(row.id), row.id).toBe(true);
      // Record #5 is read twice: its old version, then the save.
      expect(read.filter((r) => r.id === id(5)).map((r) => r.at)).toEqual([
        BASE + 5000,
        BASE + 10_000_000,
      ]);
      expect(read).toHaveLength(402);
    });

    it("reads a second shared by more than a page of records by id, then moves past it", async () => {
      const rows: Row[] = [
        ...Array.from({ length: 450 }, (_, n) => ({ id: id(n), at: BASE })),
        { id: id(900), at: BASE + 1000 },
      ];
      const read = await readAll(zoho(rows), null);
      expect(new Set(read.map((r) => r.id)).size).toBe(451);
      expect(read).toHaveLength(451);
    });

    it("returns a record saved in the same second as the time it starts from", async () => {
      const rows: Row[] = [
        { id: id(1), at: BASE },
        { id: id(2), at: BASE },
      ];
      const read = await readAll(zoho(rows), new Date(BASE));
      expect(read.map((r) => r.id)).toEqual([id(1), id(2)]);
    });
  });

  it("reads originals with Collection_Code and their artist from the directory", async () => {
    const coql = fakeCoql((q) =>
      q.includes("from Artists")
        ? page([{ id: "4400000000000000301", Name: "Test Painter", Artist_Code1: "QZ" }])
        : page([
            {
              id: "4500000000000000111",
              Product_Name: "Evening Field",
              Reference_Stock_Code: null,
              Collection_Code: "GAC",
              Artist: { id: "4400000000000000301", name: "Test Painter" },
              Modified_Time: "2026-11-23T09:00:00+00:00",
            },
          ]),
    );
    const found: unknown[] = [];
    for await (const p of new CoqlZohoCatalogueMasterReader(coql).originalsModifiedSince(null)) {
      found.push(...p);
    }
    expect(found).toEqual([
      expect.objectContaining({
        id: "4500000000000000111",
        collectionCode: "GAC",
        stockCode: null,
        artist: { id: "4400000000000000301", name: "Test Painter", code1: "QZ", code2: null },
      }),
    ]);
    const productQuery = coql.queries.find((q) => q.includes("from Products")) ?? "";
    expect(productQuery).toContain("Collection_Code");
    expect(productQuery).toContain("Modified_Time >= '1970-01-01T00:00:00+00:00'");
  });

  it("reads the other runs of an original and probes Print_Products with one id", async () => {
    const coql = fakeCoql((q) =>
      q.includes("Linked_Original_Artwork =")
        ? page([
            { id: "4600000000000000201", Run_Role: "Main", Print_Size: "A2", Print_Paper: "COT" },
          ])
        : page([]),
    );
    const reader = new CoqlZohoCatalogueMasterReader(coql);
    expect(await reader.runsOfOriginal("4500000000000000101")).toEqual([
      { id: "4600000000000000201", runRole: "Main", printSize: "A2", printPaper: "COT" },
    ]);
    await reader.probePrintProducts();
    expect(coql.queries.at(-1)).toBe(
      "select id from Print_Products where id is not null limit 0, 1",
    );
  });

  it("escapes an id in a query", async () => {
    const coql = fakeCoql(() => page([]));
    await new CoqlZohoCatalogueMasterReader(coql).runsOfOriginal("1' or '1'='1");
    expect(coql.queries[0]).toContain("Linked_Original_Artwork = '1\\' or \\'1\\'=\\'1'");
  });
});
