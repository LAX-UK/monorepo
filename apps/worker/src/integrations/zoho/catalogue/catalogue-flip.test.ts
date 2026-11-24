import type {
  ArtworkRegisterEntry,
  PrintCatalogueApplyAnswer,
} from "@auction/artwork-register-contracts";
import type { ZohoCatalogueOutcomeInput } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { ZohoFulfilmentMirror } from "../fulfilment/zoho-fulfilment-mirror.js";
import { CatalogueLiveApply, writeCount } from "./catalogue-live-apply.js";
import { createQueueRecheckHook, recheckJobData } from "./catalogue-recheck-queue.js";
import type { CataloguePrintRun } from "./catalogue-records.js";
import { copyBackPending } from "./migration/catalogue-copy-back-service.js";
import { cutoverGuardRefusal } from "./migration/cutover-guard.js";

const NOW = new Date("2026-11-24T10:00:00.000Z");

const run: CataloguePrintRun = {
  id: "7000001",
  modifiedAt: NOW,
  name: "Harbour, prints",
  printGroupId: null,
  runRef: null,
  linkedOriginalArtwork: "5000001",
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
};

const original = {
  id: "reg-1",
  kind: "original",
  stockCode: "LAX-ORI-MP-GAC-26-0037",
  title: "Harbour",
  medium: null,
  dimensions: null,
  year: 2026,
} as unknown as ArtworkRegisterEntry;
const printRow = { id: "reg-2", kind: "print", stockCode: "LAX-PRT-MP-GAC-26-0037" };

function assessed(over: Partial<ZohoCatalogueOutcomeInput> = {}): ZohoCatalogueOutcomeInput {
  return {
    module: "Print_Products",
    zohoRecordId: run.id,
    code: "LAX-PRT-MP-GAC-26-0037-A2-COT",
    title: run.name,
    outcome: "update",
    reason: null,
    holds: [],
    detail: {},
    zohoModifiedAt: NOW,
    ...over,
  };
}

function live(shopAnswer: PrintCatalogueApplyAnswer) {
  const zoho = {
    liveRun: vi.fn(async () => ({
      id: run.id,
      laxSyncState: "Applied",
      laxSyncIssue: null,
      proofsAp: null,
      proofsPp: null,
      proofsHc: null,
      proofsBat: null,
    })),
    liveProduct: vi.fn(),
    updateProduct: vi.fn(),
    updatePrintRun: vi.fn(async () => {}),
    upsertLedger: vi.fn(async () => "l1"),
    ledgerByKey: vi.fn(async () => null),
  };
  const holds = {
    reconcile: vi.fn(async (input: { holds: readonly unknown[] }) => ({
      opened: input.holds.length,
      closed: 0,
      open: input.holds as never,
    })),
    openFor: vi.fn(),
    recordsWaitingFor: vi.fn(),
    openSummary: vi.fn(),
  };
  const apply = new CatalogueLiveApply({
    zoho: zoho as never,
    shop: { apply: vi.fn(async () => shopAnswer) },
    lax: { run: vi.fn(async () => null) },
    listings: { listingFor: vi.fn(async () => null) },
    register: { issue: vi.fn(), issuePrintGroup: vi.fn(), findByZohoProductId: vi.fn() } as never,
    holds,
    recheck: { request: vi.fn(async () => {}) },
    log: { info: vi.fn(), warn: vi.fn() },
    now: () => NOW,
  });
  return { apply, zoho, holds };
}

describe("CatalogueLiveApply: a LAX Shop refusal is a hold, never an overwrite", () => {
  it("holds the run, writes Held and the reason to Zoho, and writes nothing else", async () => {
    const { apply, zoho, holds } = live({
      outcome: "refused",
      listingArtworkId: null,
      changed: [],
      refusal: {
        code: "run_fixed_after_offer",
        message: "Prints have been offered for sale, so the run is fixed.",
      },
    });
    const out = await apply.applyRun(
      run,
      assessed(),
      { original, printRow: printRow as never, listing: null },
      "recheck_zoho",
    );
    expect(out).toMatchObject({ outcome: "hold", reason: "lax_shop_refused" });
    expect(holds.reconcile).toHaveBeenCalledWith(
      expect.objectContaining({
        holds: [
          expect.objectContaining({ field: "Total_Edition_Quantity", reason: "lax_shop_refused" }),
        ],
      }),
    );
    expect(zoho.upsertLedger).not.toHaveBeenCalled();
    expect(zoho.updatePrintRun).toHaveBeenCalledWith(run.id, {
      LAX_Sync_State: "Held",
      LAX_Sync_Issue: expect.stringContaining("LAX Shop cannot apply this"),
    });
  });

  it("leaves a skipped record alone and never reads Zoho for it", async () => {
    const { apply, zoho } = live({
      outcome: "unchanged",
      listingArtworkId: null,
      changed: [],
      refusal: null,
    });
    const out = await apply.applyRun(
      run,
      assessed({ outcome: "skipped", reason: "run_not_readable" }),
      { original, printRow: printRow as never, listing: null },
      "recheck_zoho",
    );
    expect(out.outcome).toBe("skipped");
    expect(zoho.liveRun).not.toHaveBeenCalled();
  });

  it("counts writes, so a pass in step counts none", () => {
    expect(
      writeCount({
        registerRow: null,
        shop: "unchanged",
        shopChanged: [],
        ledger: null,
        writeBack: null,
        stockCodeIssued: null,
        holdsOpened: 0,
        holdsClosed: 0,
      }),
    ).toBe(0);
  });
});

describe("the revert after the flip", () => {
  const worker = (over: Record<string, unknown>) => ({
    instanceId: "w",
    fulfilmentMode: "live" as const,
    groupMode: "shadow" as const,
    catalogueMode: "off" as const,
    startedAt: NOW,
    seenAt: NOW,
    ...over,
  });

  it("copies back only while the inbound sync is off and the group mirror still shadowed", () => {
    expect(cutoverGuardRefusal("copy_back_apply", [worker({})], NOW)).toBeNull();
    expect(
      cutoverGuardRefusal("copy_back_apply", [worker({ catalogueMode: "live" })], NOW),
    ).toMatch(/inbound print sync is live/);
    expect(cutoverGuardRefusal("copy_back_apply", [worker({ groupMode: "live" })], NOW)).toMatch(
      /print group mirror is live/,
    );
  });

  it("makes the re-mirror wait for a copy-back newer than the last live activity", () => {
    const live = new Date("2026-11-24T09:00:00Z");
    expect(copyBackPending({ lastLiveAt: null, lastCopyBack: null })).toBeNull();
    expect(copyBackPending({ lastLiveAt: live, lastCopyBack: null })).toMatch(
      /--copy-back --apply/,
    );
    expect(
      copyBackPending({
        lastLiveAt: live,
        lastCopyBack: { status: "finished", finishedAt: new Date("2026-11-24T08:00:00Z") },
      }),
    ).toMatch(/copy Zoho's edits into LAX first/);
    expect(
      copyBackPending({
        lastLiveAt: live,
        lastCopyBack: { status: "finished", finishedAt: new Date("2026-11-24T09:30:00Z") },
      }),
    ).toBeNull();
    expect(
      copyBackPending({
        lastLiveAt: live,
        lastCopyBack: { status: "failed", finishedAt: new Date("2026-11-24T09:30:00Z") },
      }),
    ).not.toBeNull();
  });
});

describe("the LAX-side re-check hook (3.3)", () => {
  it("queues one job per kind of change and scope, which reads the holds when it runs", async () => {
    const add = vi.fn(async () => ({}));
    const hook = createQueueRecheckHook({ add });
    await hook.request({ waitsFor: ["reservation_done", "basket_closed"] });
    await hook.request({ waitsFor: ["original_in_register"], scopeRef: "5000001" });
    expect(add).toHaveBeenNthCalledWith(
      1,
      "zoho-catalogue-recheck",
      { waitsFor: ["basket_closed", "reservation_done"], scopeRef: null },
      expect.objectContaining({ jobId: "recheck-basket_closed+reservation_done-all" }),
    );
    expect(add).toHaveBeenNthCalledWith(
      2,
      "zoho-catalogue-recheck",
      { waitsFor: ["original_in_register"], scopeRef: "5000001" },
      expect.objectContaining({ jobId: "recheck-original_in_register-5000001" }),
    );
    expect(recheckJobData({ waitsFor: ["zoho_edit"], scopeRef: 3 })).toEqual({
      waitsFor: ["zoho_edit"],
      scopeRef: null,
    });
    expect(recheckJobData({})).toBeNull();
  });

  it("is asked by a paid order or a released edition, and never fails the order's delivery", async () => {
    const recheck = { request: vi.fn(async () => Promise.reject(new Error("redis down"))) };
    const orders = vi.fn(async () => ({ outcome: "success" as const, providerReference: "r" }));
    const mirror = new ZohoFulfilmentMirror({
      groups: { deliver: vi.fn() },
      orders: { deliver: orders },
      recheck,
    });
    const paid = await mirror.deliver({ eventType: "shop.order.paid", payload: { orderId: "o1" } });
    expect(paid.outcome).toBe("success");
    expect(recheck.request).toHaveBeenCalledWith({
      waitsFor: ["basket_closed", "reservation_done"],
    });
    await mirror.deliver({ eventType: "shop.fulfilment.dispatched", payload: { orderId: "o1" } });
    expect(recheck.request).toHaveBeenCalledOnce();
  });
});
