import { describe, expect, it } from "vitest";
import { laxShopRefusedHold } from "./catalogue-holds.js";
import { EMPTY_CODE_REGISTRY, planRegistryBackfill } from "./code-registry.js";
import { canAcceptZohoConflict, stockCodeIssuedByLaxIn } from "./field-ownership.js";
import {
  type PrintCatalogueSource,
  printCatalogueApplyRequestSchema,
  printCatalogueFieldsOf,
} from "./print-catalogue-apply.js";

function run(overrides: Partial<PrintCatalogueSource> = {}): PrintCatalogueSource {
  return {
    name: "Harbour at dusk",
    linkedOriginalArtwork: "5000001",
    runRole: "Main",
    mainPrintRun: null,
    editionType: "Numbered",
    totalEditionQuantity: 30,
    collectorAllocation: 12,
    artistAllocation: 12,
    laxAllocation: 6,
    openRatioCollector: null,
    openRatioArtist: null,
    openRatioLax: null,
    printSize: "A2",
    printPaper: "COT",
    framesOffered: ["FRN", "UNF", "XXX"],
    basePricePence: 45_000,
    proofs: { ap: 2, pp: null, hc: null, bat: 1 },
    ...overrides,
  };
}

describe("printCatalogueFieldsOf: Zoho's run in lax shop's terms", () => {
  it("maps a numbered run: plan, one size and paper, frames in Zoho's order, price and proofs", () => {
    expect(printCatalogueFieldsOf(run(), "fallback")).toEqual({
      role: "main",
      fields: {
        title: "Harbour at dusk",
        edition: { type: "numbered", size: 30, allocation: { buyer: 12, artist: 12, lax: 6 } },
        printSize: "A2",
        printPaper: "COT",
        framesOffered: ["UNF", "FRN"],
        printPricePence: 45_000,
        proofsKept: { ap: 2, pp: 0, hc: 0, bat: 1 },
      },
    });
  });

  it("maps an open run's ratio parts, and keeps no proofs on a companion", () => {
    const mapped = printCatalogueFieldsOf(
      run({
        runRole: "Companion",
        editionType: "Open",
        totalEditionQuantity: null,
        collectorAllocation: null,
        artistAllocation: null,
        laxAllocation: null,
        openRatioCollector: 10,
        openRatioArtist: 10,
        openRatioLax: 4,
        name: null,
      }),
      "Fallback title",
    );
    expect(mapped?.role).toBe("companion");
    expect(mapped?.fields.edition).toEqual({
      type: "open",
      ratio: { buyer: 10, artist: 10, lax: 4 },
    });
    expect(mapped?.fields.proofsKept).toEqual({ ap: 0, pp: 0, hc: 0, bat: 0 });
    expect(mapped?.fields.title).toBe("Fallback title");
  });

  it.each([
    ["no role", { runRole: "Other" }],
    ["an unknown edition type", { editionType: "Limited" }],
    ["a numbered run without its plan", { totalEditionQuantity: null }],
    ["an unknown size", { printSize: "A0" }],
  ] as const)("cannot read %s (a hold covers it first)", (_label, overrides) => {
    expect(printCatalogueFieldsOf(run(overrides), "t")).toBeNull();
  });

  it("is a request the route accepts", () => {
    const mapped = printCatalogueFieldsOf(run(), "t");
    const parsed = printCatalogueApplyRequestSchema.safeParse({
      zohoRecordId: "7000001",
      role: "main",
      listingArtworkId: null,
      originalZohoId: "5000001",
      mainListingArtworkId: null,
      fields: mapped?.fields,
      reason: "zoho_master",
      createIfMissing: true,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("laxShopRefusedHold", () => {
  it("is a hold waiting for a Zoho edit that says LAX keeps its values", () => {
    const hold = laxShopRefusedHold({
      field: "Total_Edition_Quantity",
      zohoValue: "run_fixed_after_offer",
      laxValue: null,
      message: "Prints have been offered for sale, so the run is fixed.",
    });
    expect(hold).toMatchObject({ reason: "lax_shop_refused", waitsFor: "zoho_edit" });
    expect(hold.message).toContain("LAX keeps its current values");
  });
});

describe("Accept Zoho's: legacy stock codes only (10.2)", () => {
  it("is offered for a legacy stock code from Zoho, never for one LAX issued", () => {
    expect(canAcceptZohoConflict("stockCode", { stockCodeIssuedByLax: false })).toBe(true);
    expect(canAcceptZohoConflict("stockCode", { stockCodeIssuedByLax: true })).toBe(false);
    expect(canAcceptZohoConflict("offerState", { stockCodeIssuedByLax: false })).toBe(false);
  });

  it("reads LAX-issued from the register's created entry", () => {
    expect(stockCodeIssuedByLaxIn([{ type: "created", payload: { issuedByLax: true } }])).toBe(
      true,
    );
    expect(stockCodeIssuedByLaxIn([{ type: "created", payload: { stockCode: "x" } }])).toBe(false);
    expect(stockCodeIssuedByLaxIn([{ type: "updated", payload: { issuedByLax: true } }])).toBe(
      false,
    );
  });
});

describe("planRegistryBackfill", () => {
  const rows = [
    { stockCode: "LAX-ORI-MP-GAC-24-0001", artistZohoId: "a1", artistName: "Mira Patel" },
    { stockCode: "LAX-ORI-MP-GAC-25-0002", artistZohoId: "a1", artistName: "Mira Patel" },
    { stockCode: "LAX-PRT-MP-SEA-26-0001", artistZohoId: "a1", artistName: "Mira Patel" },
    { stockCode: "LAX-ORI-JOHNS-AB-24-0001", artistZohoId: "a2", artistName: "Legacy" },
    { stockCode: "LAX-ORI-KT-ABCDE-24-0001", artistZohoId: "a3", artistName: "Kit T" },
    { stockCode: "not a code", artistZohoId: "a4", artistName: "X" },
    { stockCode: "LAX-ORI-QQ-AA-24-0001", artistZohoId: null, artistName: "No Zoho" },
    { stockCode: "LAX-ORI-MX-AA-24-0001", artistZohoId: "a1", artistName: "Mira Patel" },
  ];

  it("adds every conforming artist and collection once and reports every code it leaves out", () => {
    const plan = planRegistryBackfill(rows, EMPTY_CODE_REGISTRY);
    expect(plan.add.artists).toEqual([{ code: "MP", zohoArtistId: "a1", name: "Mira Patel" }]);
    expect(plan.add.collections.map((c) => `${c.artistCode}-${c.code}`).sort()).toEqual([
      "MP-GAC",
      "MP-SEA",
    ]);
    expect(plan.problems.map((p) => p.problem).sort()).toEqual([
      "artist_code_non_conforming",
      "artist_has_several_codes",
      "artist_not_in_zoho",
      "collection_code_non_conforming",
      "stock_code_unreadable",
    ]);
  });

  it("is idempotent: run again over what it stored, it adds nothing", () => {
    const first = planRegistryBackfill(rows, EMPTY_CODE_REGISTRY);
    const again = planRegistryBackfill(rows, first.add);
    expect(again.add).toEqual({ artists: [], collections: [], makers: [] });
  });

  it("never re-points a code the registry already holds for another artist", () => {
    const plan = planRegistryBackfill(rows.slice(0, 1), {
      artists: [{ code: "MP", zohoArtistId: "someone-else", name: "Other" }],
      collections: [],
      makers: [],
    });
    expect(plan.add.artists).toEqual([]);
    expect(plan.problems[0]?.problem).toBe("artist_code_on_several_artists");
  });
});
