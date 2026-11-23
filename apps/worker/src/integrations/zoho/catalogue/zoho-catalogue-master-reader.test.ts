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

  it("reads changed runs by (Modified_Time, id) key after the last one read, never by offset", async () => {
    const coql = fakeCoql((q) =>
      q.includes(">= '2026-11-23T08:45:00+00:00'")
        ? page([runRow("4600000000000000201", "2026-11-23T09:00:00+00:00")], true)
        : page([runRow("4600000000000000202", "2026-11-23T09:05:00+00:00")]),
    );
    const ids: string[][] = [];
    for await (const p of new CoqlZohoCatalogueMasterReader(coql).printRunsModifiedSince(
      new Date("2026-11-23T08:45:00.000Z"),
    )) {
      ids.push(p.map((r) => r.id));
    }
    expect(ids).toEqual([["4600000000000000201"], ["4600000000000000202"]]);
    expect(coql.queries[0]).toContain(
      "where Modified_Time >= '2026-11-23T08:45:00+00:00' order by Modified_Time asc, id asc limit 0, 200",
    );
    expect(coql.queries[1]).toContain(
      "where (Modified_Time > '2026-11-23T09:00:00+00:00' or (Modified_Time = '2026-11-23T09:00:00+00:00' and id > '4600000000000000201')) order by Modified_Time asc, id asc limit 0, 200",
    );
    for (const q of coql.queries) expect(q).toMatch(/limit 0, 200$/);
  });

  describe("against a Zoho that changes while it is read", () => {
    type Row = { id: string; at: number };
    const BASE = Date.parse("2026-11-23T09:00:00.000Z");
    const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}+00:00`;

    /** Zoho orders ids as numbers; they are digit strings of one length or another. */
    const byId = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

    /**
     * Answers the reader's COQL like Zoho: the `>=` start or the `(time, id)` keyset filter, ordered
     * by time then id, from an offset (always 0 from this reader), a page at a time.
     */
    function zoho(rows: Row[], onQuery?: (n: number) => void) {
      let n = 0;
      return fakeCoql((q) => {
        onQuery?.(n++);
        const limit = /limit (\d+), (\d+)$/.exec(q);
        const from = /where Modified_Time >= '([^']+)' order/.exec(q);
        const keyset =
          /where \(Modified_Time > '([^']+)' or \(Modified_Time = '([^']+)' and id > '(\d+)'\)\) order/.exec(
            q,
          );
        if (!limit || (!from && !keyset)) throw new Error(`unexpected query ${q}`);
        const inRange = (r: Row) => {
          if (from) return r.at >= Date.parse(from[1] as string);
          const [, gtAt, eqAt, afterId] = keyset as RegExpExecArray;
          if (gtAt !== eqAt) throw new Error(`mismatched cursor ${q}`);
          const t = Date.parse(gtAt as string);
          return r.at > t || (r.at === t && byId(r.id, afterId as string) > 0);
        };
        const matched = rows.filter(inRange).sort((x, y) => x.at - y.at || byId(x.id, y.id));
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

    it("reads a second shared by many pages of records by id, then moves past it", async () => {
      // Far more than Zoho's 2,000 offset limit in one second: keyset paging has no such limit.
      const rows: Row[] = [
        ...Array.from({ length: 2_450 }, (_, n) => ({ id: id(n), at: BASE })),
        { id: id(9_000), at: BASE + 1000 },
      ];
      const coql = zoho(rows);
      const read = await readAll(coql, null);
      expect(new Set(read.map((r) => r.id)).size).toBe(2_451);
      expect(read).toHaveLength(2_451);
      expect(coql.queries).toHaveLength(13);
    });

    it("steps over no record when one in a shared second is saved or deleted between pages", async () => {
      // 600 records in one second, across three page boundaries.
      const rows: Row[] = Array.from({ length: 600 }, (_, n) => ({ id: id(n), at: BASE }));
      const coql = zoho(rows, (n) => {
        // After each page, a record already read leaves the second: saved (#5), then deleted (#6).
        if (n === 1) (rows[5] as Row).at = BASE + 60_000;
        if (n === 2) rows.splice(6, 1);
      });
      const read = await readAll(coql, null);
      const ids = new Set(read.map((r) => r.id));
      // #200 and #400, the first records after each boundary, are the ones offset paging lost.
      for (let n = 0; n < 600; n += 1) expect(ids.has(id(n)), id(n)).toBe(true);
      expect(read.filter((r) => r.id === id(5)).map((r) => r.at)).toEqual([BASE, BASE + 60_000]);
      expect(read).toHaveLength(601);
    });

    it("misses nothing while records are inserted and saved concurrently across boundaries", async () => {
      // 1,000 records share one second; others follow. Zoho keeps whole seconds.
      const rows: Row[] = [
        ...Array.from({ length: 1_000 }, (_, n) => ({ id: id(n), at: BASE })),
        ...Array.from({ length: 300 }, (_, n) => ({
          id: id(5_000 + n),
          at: BASE + 1000 + n * 1000,
        })),
      ];
      const original = new Map(rows.map((r) => [r.id, r.at]));
      let next = 20_000;
      const coql = zoho(rows, (n) => {
        if (n === 0) return;
        // Before every later page: two new records are inserted (at the time Zoho saves them, after
        // everything read), one record of the shared second already read is saved, and one not
        // yet read is saved past the cursor.
        const now = BASE + 1_000_000 + n * 10_000;
        rows.push({ id: id(next++), at: now });
        rows.push({ id: id(next++), at: now });
        (rows[n] as Row).at = now + 1000;
        (rows[999 - n] as Row).at = now + 2000;
      });
      const read = await readAll(coql, null);
      const versions = new Set(read.map((r) => `${r.id}|${r.at}`));
      // Every record is read: at its original time, or at a time it was saved to during the read.
      for (const [rid] of original) {
        expect(
          read.some((r) => r.id === rid),
          rid,
        ).toBe(true);
      }
      // Every inserted record is read, and so is every record's final version.
      for (const r of rows) expect(versions.has(`${r.id}|${r.at}`), r.id).toBe(true);
      // No version is returned twice.
      expect(versions.size).toBe(read.length);
    });

    it("refuses to go on when Zoho answers a page that does not move the cursor forward", async () => {
      const coql = fakeCoql(() =>
        page([runRow("4600000000000000201", "2026-11-23T09:00:00+00:00")], true),
      );
      await expect(readAll(coql, null)).rejects.toThrow("zoho_catalogue_read_cannot_advance");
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
