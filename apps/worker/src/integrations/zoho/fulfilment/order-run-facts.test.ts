import type { ArtworkRegisterEntry } from "@auction/artwork-register-contracts";
import type { IZohoCatalogueRecordLock } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { CrmGatewayError } from "../../crm/crm-gateway-error.js";
import { CrmCatalogueMigrationZoho } from "../catalogue/migration/crm-catalogue-migration-zoho.js";
import { FakeZohoCrm } from "../catalogue/migration/fake-zoho-crm.fixture.js";
import type { MigrationLaxRunFacts } from "../catalogue/migration/migration-ports.js";
import { laxRunFacts } from "../catalogue/migration/migration-test-support.fixture.js";
import { orderFacts, printLine } from "./order-facts.fixture.js";
import type { OrderFulfilmentFacts, PrintLineFacts } from "./order-facts.js";
import { OrderMirror } from "./order-mirror.js";
import { OrderRunFacts, type OrderRunFactsMode } from "./order-run-facts.js";
import { ZohoFulfilmentMirror } from "./zoho-fulfilment-mirror.js";
import { CrmZohoOrderRecords } from "./zoho-order-modules.js";

const GROUP = "LAX-PRT-MP-GAC-26-0037";
const MAIN_REF = `${GROUP}-A3-HAH`;
const COMP_REF = `${GROUP}-A2-COT`;
const MAIN = "00000000-0000-4000-8000-0000000000a1";
const COMP = "00000000-0000-4000-8000-0000000000c1";
const FIELDS = {
  orderRef: "LAX_Order_Ref",
  framingSpec: "LAX_Framing_Spec",
  dispatchPrints: "LAX_Prints",
};
const ORIGINAL = {
  id: "reg-orig",
  zohoProductId: "zp-orig",
  stockCode: "LAX-ORI-MP-GAC-26-0037",
  kind: "original",
} as ArtworkRegisterEntry;
const FIRST_SALE = new Date("2026-11-20T10:00:00Z");

const mainRun = (over: Partial<MigrationLaxRunFacts> = {}) =>
  laxRunFacts({
    artworkId: MAIN,
    original: { zohoProductId: "zp-orig", stockCode: ORIGINAL.stockCode },
    size: "A3",
    paper: "HAH",
    ...over,
  });

const companionRun = (over: Partial<MigrationLaxRunFacts> = {}) =>
  laxRunFacts({
    artworkId: COMP,
    role: "companion",
    mainArtworkId: MAIN,
    original: { zohoProductId: "zp-orig", stockCode: ORIGINAL.stockCode },
    size: "A2",
    paper: "COT",
    ...over,
  });

const sold = (over: Partial<MigrationLaxRunFacts> = {}): Partial<MigrationLaxRunFacts> => ({
  limits: { firstSaleAt: FIRST_SALE, highestNumber: 7, allocated: { COL: 1, ART: 0, LAX: 0 } },
  actuals: { collector: 1, artist: 0, lax: 0, heldForCollector: 0 },
  ...over,
});

/** Zoho after the flip: both runs with their offer, both ledgers, nothing sold yet. */
function seedZoho(
  over: { main?: Record<string, unknown>; companion?: Record<string, unknown> } = {},
) {
  const zoho = new FakeZohoCrm();
  zoho.seed("Print_Products", {
    id: "7001",
    Name: "Harbour at dusk",
    Linked_Original_Artwork: { id: "zp-orig" },
    Run_Role: "Main",
    Edition_Type: "Numbered",
    Print_Size: "A3",
    Print_Paper: "HAH",
    Frames_Offered: ["UNF", "FRB"],
    Print_Group_ID: GROUP,
    LAX_Run_Ref: MAIN_REF,
    Print_Sold: false,
    ...over.main,
  });
  zoho.seed("Print_Products", {
    id: "7002",
    Name: "Harbour at dusk, A2",
    Linked_Original_Artwork: { id: "zp-orig" },
    Run_Role: "Companion",
    Main_Print_Run: { id: "7001" },
    Edition_Type: "Numbered",
    Print_Size: "A2",
    Print_Paper: "COT",
    Frames_Offered: ["UNF"],
    LAX_Run_Ref: COMP_REF,
    Print_Sold: false,
    ...over.companion,
  });
  for (const [id, key, run] of [
    ["8001", `group:${GROUP}`, "7001"],
    ["8002", `run:${COMP_REF}`, "7002"],
  ] as const) {
    zoho.seed("Edition_Ledgers", {
      id,
      LAX_Mirror_Key: key,
      Linked_Print_Product_Group: { id: run },
      Total_Edition: 24,
      Assigned_To_Client: 0,
      Assigned_To_Artist: 0,
      Assigned_To_LAX: 0,
      Print_Sold: 0,
    });
  }
  return zoho;
}

/** The catalogue sync's record lock held in memory; a record can be marked as held elsewhere. */
function memoryLock() {
  const busy = new Set<string>();
  const lock: IZohoCatalogueRecordLock = {
    async tryWithRecordLock(_module, id, fn) {
      if (busy.has(id)) return { acquired: false };
      busy.add(id);
      try {
        return { acquired: true, value: await fn() };
      } finally {
        busy.delete(id);
      }
    },
  };
  return { lock, busy };
}

const mainLine = (over: Partial<PrintLineFacts> = {}) =>
  printLine({ printsArtworkId: MAIN, ...over });
const companionLine = (over: Partial<PrintLineFacts> = {}) =>
  printLine({
    lineId: "pl-2",
    printsArtworkId: COMP,
    isMainRun: false,
    printSize: "A2",
    printPaper: "Cotton Rag",
    allocation: "artist",
    ...over,
  });

function setup(input: {
  zoho?: FakeZohoCrm;
  runs?: MigrationLaxRunFacts[];
  facts?: OrderFulfilmentFacts;
  catalogue?: OrderRunFactsMode;
  mirror?: "dry_run" | "live";
}) {
  const zoho = input.zoho ?? seedZoho();
  const runs = new Map((input.runs ?? [mainRun(sold())]).map((run) => [run.artworkId, run]));
  const laxRun = vi.fn(async (id: string) => runs.get(id) ?? null);
  const queries: string[] = [];
  const gateway = {
    queryCoql: (q: string) => {
      queries.push(q);
      return zoho.queryCoql(q);
    },
    upsert: (i: Parameters<FakeZohoCrm["upsert"]>[0]) => zoho.upsert(i),
    updateById: (i: Parameters<FakeZohoCrm["updateById"]>[0]) => zoho.updateById(i),
    createRecord: async () => {
      throw new Error("the order mirror creates records by key only");
    },
  };
  const records = new CrmZohoOrderRecords(gateway);
  const { lock, busy } = memoryLock();
  const log = { info: vi.fn(), warn: vi.fn() };
  const runFacts = input.catalogue
    ? new OrderRunFacts({
        lax: { run: laxRun },
        zoho: new CrmCatalogueMigrationZoho(gateway),
        records,
        lock,
        mode: input.catalogue,
        log,
      })
    : undefined;
  const runSales = vi.fn(async () => ({ collector: 1, artist: 0, lax: 0, heldForCollector: null }));
  const mirror = new OrderMirror({
    facts: {
      read: vi.fn(async () => input.facts ?? orderFacts({ prints: [mainLine()] })),
      runSales,
    },
    register: { findByZohoProductId: vi.fn(async () => ORIGINAL) },
    zoho: records,
    fields: FIELDS,
    mode: input.mirror ?? "live",
    ...(runFacts ? { runFacts } : {}),
    log,
  });
  return { zoho, runs, mirror, busy, log, laxRun, runSales, queries };
}

const writesTo = (zoho: FakeZohoCrm, module: string) =>
  zoho.writes.filter((write) => write.module === module);

describe("order mirror, catalogue step live (PR 3c)", () => {
  it("keeps the main run's sale facts and ledger, and a second delivery writes nothing", async () => {
    const t = setup({ catalogue: "live" });
    expect(await t.mirror.deliver("order-1")).toEqual({
      outcome: "success",
      providerReference: "Order:LAX-S-10482",
    });
    expect(t.zoho.find("Print_Products", "7001")).toMatchObject({
      LAX_First_Sale: "2026-11-20",
      LAX_Highest_Number_Allocated: 7,
      LAX_Allocated_COL: 1,
      LAX_Allocated_ART: 0,
      LAX_Allocated_LAX: 0,
      Print_Sold: true,
    });
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({
      Assigned_To_Client: 1,
      Print_Sold: 1,
      Total_Edition: 24,
    });
    expect(t.zoho.findBy("Print_SKUs", "SKU", `${MAIN_REF}-UNF-COL`)).toMatchObject({
      Linked_Print_Product_Group: { id: "7001" },
    });
    // The old ledger path is replaced, not run as well.
    expect(t.runSales).not.toHaveBeenCalled();

    const before = t.zoho.writes.length;
    expect(await t.mirror.deliver("order-1")).toEqual({
      outcome: "skipped",
      reason: "order_already_in_sync",
    });
    expect(t.zoho.writes.length).toBe(before);
  });

  it("keeps a companion run's own record and ledger and links its SKU to it", async () => {
    const t = setup({
      catalogue: "live",
      runs: [
        mainRun(),
        companionRun(
          sold({
            limits: {
              firstSaleAt: FIRST_SALE,
              highestNumber: 3,
              allocated: { COL: 0, ART: 1, LAX: 0 },
            },
            actuals: { collector: 0, artist: 1, lax: 0, heldForCollector: 0 },
          }),
        ),
      ],
      facts: orderFacts({ prints: [companionLine()] }),
    });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.zoho.find("Print_Products", "7002")).toMatchObject({
      LAX_First_Sale: "2026-11-20",
      LAX_Allocated_ART: 1,
      Print_Sold: true,
    });
    expect(t.zoho.find("Edition_Ledgers", "8002")).toMatchObject({
      Assigned_To_Artist: 1,
      Print_Sold: 1,
    });
    expect(t.zoho.findBy("Print_SKUs", "SKU", `${COMP_REF}-UNF-ART`)).toMatchObject({
      Linked_Print_Product_Group: { id: "7002" },
    });
    // The main run sold nothing on this order and is not touched.
    expect(t.zoho.writes.filter((w) => w.id === "7001" || w.id === "8001")).toEqual([]);
  });

  it("fails a line whose SKU is outside the run's Zoho offer, and still keeps the run's facts", async () => {
    const t = setup({
      catalogue: "live",
      zoho: seedZoho({ main: { Frames_Offered: ["FRB"] } }),
      // LAX applied the removal too, so neither side offers the frame.
      runs: [mainRun(sold({ frames: ["FRB"] }))],
    });
    const result = await t.mirror.deliver("order-1");
    expect(result.outcome).toBe("fatal");
    expect(result.outcome === "fatal" && (result.error as CrmGatewayError).message).toMatch(
      /pl-1: SKU LAX-PRT-MP-GAC-26-0037-A3-HAH-UNF-COL is outside the run's Zoho offer \(frame_not_offered\)/,
    );
    expect(writesTo(t.zoho, "Print_SKUs")).toEqual([]);
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({ Assigned_To_Client: 1 });
  });

  it("refuses every SKU of a run whose offer neither Zoho nor LAX defines", async () => {
    const t = setup({
      catalogue: "live",
      zoho: seedZoho({ main: { Print_Size: null } }),
      runs: [mainRun(sold({ size: null }))],
    });
    const result = await t.mirror.deliver("order-1");
    expect(result.outcome === "fatal" && (result.error as CrmGatewayError).message).toMatch(
      /the run's offer is not in Zoho/,
    );
    expect(writesTo(t.zoho, "Print_SKUs")).toEqual([]);
  });

  it("a size blanked in Zoho and held by the sync does not refuse what LAX still sells", async () => {
    const t = setup({ catalogue: "live", zoho: seedZoho({ main: { Print_Size: null } }) });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.zoho.findBy("Print_SKUs", "SKU", `${MAIN_REF}-UNF-COL`)).toBeDefined();
  });

  it("a size change held by the sync (LAX keeps A3) never refuses the run's sales (review 1, J)", async () => {
    // Staff changed Print_Size to A2 in Zoho; the sync holds it, so LAX still sells the A3 run.
    const t = setup({ catalogue: "live", zoho: seedZoho({ main: { Print_Size: "A2" } }) });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.zoho.findBy("Print_SKUs", "SKU", `${MAIN_REF}-UNF-COL`)).toMatchObject({
      Linked_Print_Product_Group: { id: "7001" },
    });
  });

  it("a frame removed after the sale never wipes the print off its dispatch record (review 1, A)", async () => {
    const dispatching = orderFacts({
      prints: [mainLine()],
      anyPackConfirmed: true,
      fulfilment: { status: "in_production", carrier: null, trackingNumber: null },
    });
    const zoho = seedZoho();
    const sale = setup({ catalogue: "live", zoho, facts: dispatching });
    expect((await sale.mirror.deliver("order-1")).outcome).toBe("success");
    const dispatch = zoho.findBy("Dispatch_Fulfilments", "LAX_Order_Ref", "LAX-S-10482");
    expect(String(dispatch?.LAX_Prints)).toContain(`${MAIN_REF}-UNF-COL`);

    // Staff remove UNF from the offer in Zoho, and LAX applies it: no new UNF sale is possible.
    Object.assign(zoho.find("Print_Products", "7001") ?? {}, { Frames_Offered: ["FRB"] });
    const later = setup({
      catalogue: "live",
      zoho,
      facts: dispatching,
      runs: [mainRun(sold({ frames: ["FRB"] }))],
    });
    const fulfilment = new ZohoFulfilmentMirror({
      groups: { deliver: vi.fn() },
      orders: later.mirror,
    });
    const before = zoho.writes.length;
    for (const eventType of [
      "shop.print.pack_confirmed",
      "shop.order.paid",
      "shop.print.swapped",
    ]) {
      const result = await fulfilment.deliver({ eventType, payload: { orderId: "order-1" } });
      expect(result).toEqual({ outcome: "skipped", reason: "order_already_in_sync" });
    }
    expect(zoho.writes.length).toBe(before);
    expect(
      String(zoho.findBy("Dispatch_Fulfilments", "LAX_Order_Ref", "LAX-S-10482")?.LAX_Prints),
    ).toContain(`${MAIN_REF}-UNF-COL`);
  });

  it("on a refund clears the first sale and the sold box and lowers the ledger", async () => {
    const zoho = seedZoho({
      main: {
        LAX_First_Sale: "2026-11-20",
        LAX_Highest_Number_Allocated: 7,
        LAX_Allocated_COL: 1,
        LAX_Allocated_ART: 0,
        LAX_Allocated_LAX: 0,
        Print_Sold: true,
      },
    });
    Object.assign(zoho.find("Edition_Ledgers", "8001") ?? {}, {
      Assigned_To_Client: 1,
      Print_Sold: 1,
    });
    const t = setup({
      catalogue: "live",
      zoho,
      runs: [mainRun()],
      facts: orderFacts({ prints: [mainLine({ released: true })] }),
    });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.zoho.find("Print_Products", "7001")).toMatchObject({
      LAX_First_Sale: null,
      LAX_Highest_Number_Allocated: 0,
      LAX_Allocated_COL: 0,
      Print_Sold: false,
    });
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({
      Assigned_To_Client: 0,
      Print_Sold: 0,
    });
  });

  it("retries while the catalogue sync holds the run's record, then catches up", async () => {
    const t = setup({ catalogue: "live" });
    t.busy.add("7001");
    const fulfilment = new ZohoFulfilmentMirror({
      groups: { deliver: vi.fn() },
      orders: t.mirror,
    });
    const busy = await fulfilment.deliver({
      eventType: "shop.order.paid",
      payload: { orderId: "order-1" },
    });
    expect(busy.outcome).toBe("retry");
    expect(busy.outcome === "retry" && (busy.error as CrmGatewayError).code).toBe(
      "catalogue_record_busy",
    );
    expect(t.zoho.find("Print_Products", "7001")?.LAX_First_Sale).toBeUndefined();

    t.busy.delete("7001");
    const retried = await fulfilment.deliver({
      eventType: "shop.order.paid",
      payload: { orderId: "order-1" },
    });
    expect(retried.outcome).toBe("success");
    expect(t.zoho.find("Print_Products", "7001")).toMatchObject({ LAX_First_Sale: "2026-11-20" });
  });

  it("retries a run or ledger the catalogue sync has not made yet", async () => {
    const noRecord = setup({ catalogue: "live", zoho: new FakeZohoCrm() });
    await expect(noRecord.mirror.deliver("order-1")).rejects.toMatchObject({
      code: "print_group_not_in_zoho",
      retryable: true,
    });

    const zoho = seedZoho();
    zoho.records.Edition_Ledgers = [];
    const noLedger = setup({ catalogue: "live", zoho });
    await expect(noLedger.mirror.deliver("order-1")).rejects.toMatchObject({
      code: "edition_ledger_not_in_zoho",
      retryable: true,
    });
  });

  it("a companion with no Print_Products record yet is retried, not written to the main run", async () => {
    const zoho = seedZoho();
    zoho.records.Print_Products = zoho.records.Print_Products.filter((r) => r.id !== "7002");
    const t = setup({
      catalogue: "live",
      zoho,
      runs: [mainRun(), companionRun(sold())],
      facts: orderFacts({ prints: [companionLine()] }),
    });
    await expect(t.mirror.deliver("order-1")).rejects.toMatchObject({
      code: "print_run_not_in_zoho",
    });
    expect(writesTo(t.zoho, "Print_SKUs")).toEqual([]);
  });

  it("a companion ledger not in Zoho yet never blocks the rest of the order (review 2, C)", async () => {
    const zoho = seedZoho();
    zoho.records.Edition_Ledgers = zoho.records.Edition_Ledgers.filter((r) => r.id !== "8002");
    const t = setup({
      catalogue: "live",
      zoho,
      runs: [mainRun(sold()), companionRun(sold())],
      facts: orderFacts({
        prints: [mainLine(), companionLine()],
        anyPackConfirmed: true,
        fulfilment: { status: "in_production", carrier: null, trackingNumber: null },
      }),
    });
    const fulfilment = new ZohoFulfilmentMirror({ groups: { deliver: vi.fn() }, orders: t.mirror });
    const event = { eventType: "shop.order.paid", payload: { orderId: "order-1" } };
    const first = await fulfilment.deliver(event);
    expect(first.outcome).toBe("retry");
    expect(first.outcome === "retry" && (first.error as CrmGatewayError).code).toBe(
      "edition_ledger_not_in_zoho",
    );
    // Everything else on the order is written: the dispatch with both prints, the SKUs and the
    // main run's facts.
    const prints = String(
      zoho.findBy("Dispatch_Fulfilments", "LAX_Order_Ref", "LAX-S-10482")?.LAX_Prints,
    );
    expect(prints).toContain(`${MAIN_REF}-UNF-COL`);
    expect(prints).toContain(`${COMP_REF}-UNF-ART`);
    expect(zoho.find("Print_Products", "7001")).toMatchObject({ LAX_First_Sale: "2026-11-20" });
    expect(zoho.find("Edition_Ledgers", "8001")).toMatchObject({ Assigned_To_Client: 1 });

    // The catalogue sync makes the ledger: the retry completes the companion's facts.
    zoho.seed("Edition_Ledgers", {
      id: "8002",
      LAX_Mirror_Key: `run:${COMP_REF}`,
      Linked_Print_Product_Group: { id: "7002" },
      Total_Edition: 24,
      Assigned_To_Client: 0,
      Assigned_To_Artist: 0,
      Assigned_To_LAX: 0,
      Print_Sold: 0,
    });
    expect((await fulfilment.deliver(event)).outcome).toBe("success");
    expect(zoho.find("Edition_Ledgers", "8002")).toMatchObject({ Assigned_To_Client: 1 });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("skipped");
  });

  it("a companion with no record yet: the main run, dispatch and framing are still written (review 2)", async () => {
    const zoho = seedZoho();
    zoho.records.Print_Products = zoho.records.Print_Products.filter((r) => r.id !== "7002");
    const t = setup({
      catalogue: "live",
      zoho,
      runs: [mainRun(sold()), companionRun(sold())],
      facts: orderFacts({
        prints: [mainLine(), companionLine()],
        anyPackConfirmed: true,
        fulfilment: { status: "in_production", carrier: null, trackingNumber: null },
      }),
    });
    await expect(t.mirror.deliver("order-1")).rejects.toMatchObject({
      code: "print_run_not_in_zoho",
      retryable: true,
    });
    expect(
      String(zoho.findBy("Dispatch_Fulfilments", "LAX_Order_Ref", "LAX-S-10482")?.LAX_Prints),
    ).toContain(`${COMP_REF}-UNF-ART`);
    expect(zoho.findBy("Print_SKUs", "SKU", `${MAIN_REF}-UNF-COL`)).toBeDefined();
    // Nothing is hung from the wrong record while the companion's is missing.
    expect(zoho.findBy("Print_SKUs", "SKU", `${COMP_REF}-UNF-ART`)).toBeUndefined();
    expect(zoho.find("Print_Products", "7001")).toMatchObject({ LAX_First_Sale: "2026-11-20" });
  });

  it("a write Zoho refuses half way is finished by the retry, nothing written twice", async () => {
    const t = setup({ catalogue: "live" });
    t.zoho.refuseNextWrite("7001");
    const first = await t.mirror.deliver("order-1").catch((error: unknown) => error);
    expect(first).toMatchObject({ code: "INVALID_DATA" });
    // The ledger landed before the refused Print_Products write.
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({ Assigned_To_Client: 1 });
    const ledgerWrites = writesTo(t.zoho, "Edition_Ledgers").length;

    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(writesTo(t.zoho, "Edition_Ledgers").length).toBe(ledgerWrites);
    expect(t.zoho.find("Print_Products", "7001")).toMatchObject({ LAX_First_Sale: "2026-11-20" });
  });

  it("leaves a proof's line on today's path", async () => {
    const t = setup({
      catalogue: "live",
      runs: [mainRun(sold())],
      facts: orderFacts({
        prints: [mainLine({ printsArtworkId: "proof-listing", isMainRun: false })],
      }),
    });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.laxRun).toHaveBeenCalledWith("proof-listing");
    // Linked to the main group, as before; no run facts written for it.
    expect(t.zoho.findBy("Print_SKUs", "SKU", `${MAIN_REF}-UNF-COL`)).toMatchObject({
      Linked_Print_Product_Group: { id: "7001" },
    });
    expect(t.zoho.find("Print_Products", "7001")?.LAX_First_Sale).toBeUndefined();
  });
});

describe("order mirror, catalogue step in a dry run (PR 3c)", () => {
  it("logs what it would write and refuse, and delivers the order exactly as before", async () => {
    const t = setup({
      catalogue: "dry_run",
      zoho: seedZoho({ main: { Frames_Offered: ["FRB"] } }),
      runs: [mainRun(sold({ frames: ["FRB"] }))],
    });
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    // Today's path: the SKU is written and the ledger counted from the order facts.
    expect(t.zoho.findBy("Print_SKUs", "SKU", `${MAIN_REF}-UNF-COL`)).toBeDefined();
    expect(t.runSales).toHaveBeenCalled();
    expect(t.zoho.find("Print_Products", "7001")?.LAX_First_Sale).toBeUndefined();
    const messages = t.log.info.mock.calls.map((call) => call[1]);
    expect(messages).toContain(
      "order mirror catalogue step (dry run): this SKU would fail the order for staff",
    );
    expect(messages).toContain("order mirror catalogue step would update, nothing written");
  });

  it("a read that fails in the dry run never changes the delivery", async () => {
    const t = setup({ catalogue: "dry_run" });
    t.laxRun.mockRejectedValue(new Error("permission denied for table shop_artwork"));
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.log.warn).toHaveBeenCalled();
  });

  it("with the step off, nothing of it is read", async () => {
    const t = setup({});
    expect((await t.mirror.deliver("order-1")).outcome).toBe("success");
    expect(t.laxRun).not.toHaveBeenCalled();
  });
});

describe("run facts from listing events (PR 3c)", () => {
  const openRun = (held: number) =>
    mainRun({
      edition: { type: "open", ratio: { collector: 10, artist: 10, lax: 4 } },
      limits: { firstSaleAt: FIRST_SALE, highestNumber: 0, allocated: { COL: 0, ART: 0, LAX: 1 } },
      actuals: { collector: 0, artist: 0, lax: 1, heldForCollector: held },
    });

  function openZoho() {
    const zoho = seedZoho({ main: { Edition_Type: "Open", LAX_First_Sale: "2026-11-20" } });
    Object.assign(zoho.find("Edition_Ledgers", "8001") ?? {}, {
      Total_Edition: null,
      Assigned_To_LAX: 1,
      Print_Sold: 1,
      Held_For_Collector: 3,
    });
    Object.assign(zoho.find("Print_Products", "7001") ?? {}, { Print_Sold: true });
    return zoho;
  }

  it("the original sold: held prints not yet sold leave Held_For_Collector, sold ones stay LAX's", async () => {
    const t = setup({ catalogue: "live", zoho: openZoho(), runs: [openRun(0)] });
    const groups = { deliver: vi.fn(async () => ({ outcome: "skipped" as const, reason: "x" })) };
    const fulfilment = new ZohoFulfilmentMirror({ groups, orders: t.mirror });
    const event = { eventType: "shop.editions.allocated", aggregateId: MAIN };
    expect(await fulfilment.deliver(event)).toEqual({
      outcome: "success",
      providerReference: `Run:${MAIN}`,
    });
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({
      Held_For_Collector: 0,
      Assigned_To_LAX: 1,
      Print_Sold: 1,
    });
    // Again: in step, so the group mirror's own result stands.
    expect(await fulfilment.deliver(event)).toEqual({ outcome: "skipped", reason: "x" });
  });

  it("a title, price or image edit (shop.artwork.updated) costs no run reads (review 3)", async () => {
    const t = setup({ catalogue: "live", zoho: openZoho(), runs: [openRun(0)] });
    const groups = { deliver: vi.fn(async () => ({ outcome: "skipped" as const, reason: "x" })) };
    const fulfilment = new ZohoFulfilmentMirror({ groups, orders: t.mirror });
    expect(
      await fulfilment.deliver({ eventType: "shop.artwork.updated", aggregateId: MAIN }),
    ).toEqual({ outcome: "skipped", reason: "x" });
    expect(groups.deliver).toHaveBeenCalledWith(MAIN);
    expect(t.laxRun).not.toHaveBeenCalled();
    expect(t.queries).toEqual([]);
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({ Held_For_Collector: 3 });
  });

  it("shop.editions.allocated reads the run's record once to find it and once under the lock (review 3)", async () => {
    const t = setup({ catalogue: "live", zoho: openZoho(), runs: [openRun(0)] });
    const fulfilment = new ZohoFulfilmentMirror({
      groups: { deliver: vi.fn(async () => ({ outcome: "skipped" as const, reason: "x" })) },
      orders: t.mirror,
    });
    await fulfilment.deliver({ eventType: "shop.editions.allocated", aggregateId: MAIN });
    // Find (with the offer), then under the lock: the record, its Print_Sold and the ledger.
    expect(t.queries).toHaveLength(4);
    expect(t.queries.filter((q) => q.includes("from Print_Products where id ="))).toHaveLength(1);
  });

  it("an open run's numbered limit fields are never written", async () => {
    const t = setup({ catalogue: "live", zoho: openZoho(), runs: [openRun(2)] });
    expect(await t.mirror.deliverRun(MAIN)).toBe(1);
    const products = writesTo(t.zoho, "Print_Products");
    expect(products).toEqual([]);
    expect(t.zoho.find("Edition_Ledgers", "8001")).toMatchObject({ Held_For_Collector: 2 });
  });

  it("is a no-op in a dry run and for a listing that is not a run", async () => {
    const dry = setup({ catalogue: "dry_run", zoho: openZoho(), runs: [openRun(0)] });
    expect(await dry.mirror.deliverRun(MAIN)).toBe(0);
    expect(dry.zoho.writes).toEqual([]);
    const live = setup({ catalogue: "live", runs: [] });
    expect(await live.mirror.deliverRun("not-a-run")).toBe(0);
    const off = setup({});
    expect(await off.mirror.deliverRun(MAIN)).toBe(0);
  });
});
