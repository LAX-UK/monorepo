import { describe, expect, it } from "vitest";
import {
  DEFAULT_OPEN_RATIO_FIELDS,
  type ZohoEditionFields,
  apportionmentRatioOf,
  editionTypeFromZoho,
  planFindings,
  printRunPlanOf,
} from "./print-run-plan.js";
import {
  type RunOffer,
  deriveRunRef,
  isSkuInOffer,
  ledgerMirrorKey,
  offeredSkus,
  runOfferOf,
  runRefFor,
  runRoleFromZoho,
  runSpecDiffersFromRef,
  skuOfferRefusal,
} from "./print-run.js";

const GROUP = "LAX-PRT-MP-GAC-26-0037";

describe("run role", () => {
  it("reads Main and Companion, defaults a blank role to main, and refuses anything else", () => {
    expect(runRoleFromZoho("Main")).toBe("main");
    expect(runRoleFromZoho("Companion")).toBe("companion");
    expect(runRoleFromZoho(null)).toBe("main");
    expect(runRoleFromZoho("  ")).toBe("main");
    expect(runRoleFromZoho("Secondary")).toBeNull();
  });
});

describe("LAX_Run_Ref", () => {
  it("is <Print_Group_ID>-<SIZE>-<PAPER>", () => {
    expect(deriveRunRef(GROUP, "A2", "COT")).toBe("LAX-PRT-MP-GAC-26-0037-A2-COT");
  });

  it("writes a legacy PRI group as PRT, like the SKU", () => {
    expect(deriveRunRef("LAX-PRI-MP-GAC-26-0037", "A3", "BAR")).toBe(
      "LAX-PRT-MP-GAC-26-0037-A3-BAR",
    );
  });

  it("is the SKU without frame and holder", () => {
    const ref = deriveRunRef(GROUP, "A2", "COT");
    expect(`${ref}-FRB-ART`).toBe("LAX-PRT-MP-GAC-26-0037-A2-COT-FRB-ART");
  });

  it("is null for an original's code or a size or paper outside the lists", () => {
    expect(deriveRunRef("LAX-ORI-MP-GAC-26-0037", "A2", "COT")).toBeNull();
    expect(deriveRunRef(GROUP, "A0", "COT")).toBeNull();
    expect(deriveRunRef(GROUP, "A2", "SILK")).toBeNull();
  });

  it("is derived on the first import and never re-derived", () => {
    expect(runRefFor({ runRef: null, printGroupId: GROUP, size: "A2", paper: "COT" })).toBe(
      "LAX-PRT-MP-GAC-26-0037-A2-COT",
    );
    const written = "LAX-PRT-MP-GAC-26-0037-A2-COT";
    expect(runRefFor({ runRef: written, printGroupId: GROUP, size: "A1", paper: "BAR" })).toBe(
      written,
    );
  });

  it("a later size or paper leaves the reference and the ledger key unchanged, and is detected", () => {
    const written = "LAX-PRT-MP-GAC-26-0037-A2-COT";
    const ref = runRefFor({
      runRef: written,
      printGroupId: GROUP,
      size: "A1",
      paper: "COT",
    }) as string;
    expect(ledgerMirrorKey({ role: "companion", runRef: ref })).toBe(`run:${written}`);
    expect(runSpecDiffersFromRef(written, "A1", "COT")).toBe(true);
    expect(runSpecDiffersFromRef(written, "A2", "BAR")).toBe(true);
    expect(runSpecDiffersFromRef(written, "A2", "COT")).toBe(false);
  });
});

describe("ledger key", () => {
  it("is group:{code} for a main run and run:{LAX_Run_Ref} for a companion", () => {
    expect(ledgerMirrorKey({ role: "main", printGroupId: GROUP })).toBe(`group:${GROUP}`);
    expect(ledgerMirrorKey({ role: "companion", runRef: `${GROUP}-A3-BAR` })).toBe(
      `run:${GROUP}-A3-BAR`,
    );
  });
});

describe("SKU in offer", () => {
  const offer: RunOffer = { printGroupId: GROUP, size: "A3", paper: "COT", frames: ["UNF", "FRB"] };

  it("accepts every holder for an offered frame", () => {
    for (const alloc of ["COL", "ART", "LAX"]) {
      expect(isSkuInOffer(`${GROUP}-A3-COT-FRB-${alloc}`, offer)).toBe(true);
    }
  });

  it("accepts a SKU when the run's group is a legacy PRI code", () => {
    expect(
      isSkuInOffer(`${GROUP}-A3-COT-UNF-ART`, { ...offer, printGroupId: "LAX-PRI-MP-GAC-26-0037" }),
    ).toBe(true);
  });

  it.each([
    ["not_a_sku", "LAX-PRT-MP-GAC-26-0037-A3"],
    ["other_print_group", "LAX-PRT-MP-GAC-26-0038-A3-COT-FRB-ART"],
    ["size_not_offered", `${GROUP}-A2-COT-FRB-ART`],
    ["paper_not_offered", `${GROUP}-A3-BAR-FRB-ART`],
    ["frame_not_offered", `${GROUP}-A3-COT-FRN-ART`],
  ])("refuses %s", (reason, sku) => {
    expect(skuOfferRefusal(sku, offer)).toBe(reason);
    expect(isSkuInOffer(sku, offer)).toBe(false);
  });

  it("lists every SKU the offer allows: one per frame and holder, at most 12", () => {
    expect(offeredSkus(offer)).toHaveLength(6);
    expect(offeredSkus({ ...offer, frames: ["UNF", "FRB", "FRW", "FRN"] })).toHaveLength(12);
    for (const sku of offeredSkus(offer)) expect(isSkuInOffer(sku, offer)).toBe(true);
  });

  it("keeps a companion's SKUs apart from the main run's", () => {
    const main: RunOffer = { printGroupId: GROUP, size: "A2", paper: "COT", frames: ["UNF"] };
    const companion: RunOffer = { printGroupId: GROUP, size: "A3", paper: "COT", frames: ["UNF"] };
    const mainSkus = new Set(offeredSkus(main));
    expect(offeredSkus(companion).some((sku) => mainSkus.has(sku))).toBe(false);
    for (const sku of offeredSkus(companion)) expect(isSkuInOffer(sku, main)).toBe(false);
  });
});

const NUMBERED: ZohoEditionFields = {
  editionType: "Numbered",
  totalEditionQuantity: 24,
  collectorAllocation: 10,
  artistAllocation: 10,
  laxAllocation: 4,
  openRatioCollector: null,
  openRatioArtist: null,
  openRatioLax: null,
};
const OPEN: ZohoEditionFields = {
  editionType: "Open",
  totalEditionQuantity: null,
  collectorAllocation: null,
  artistAllocation: null,
  laxAllocation: null,
  openRatioCollector: 10,
  openRatioArtist: 10,
  openRatioLax: 4,
};

describe("rule 6: numbered plan and open ratio are separate", () => {
  it("reads the edition type", () => {
    expect(editionTypeFromZoho("Numbered")).toBe("numbered");
    expect(editionTypeFromZoho("Open")).toBe("open");
    expect(editionTypeFromZoho("Limited")).toBeNull();
    expect(editionTypeFromZoho(null)).toBeNull();
  });

  it("a numbered run's plan is counts and has no ratio", () => {
    expect(printRunPlanOf(NUMBERED)).toEqual({
      editionType: "numbered",
      plan: {
        totalEditionQuantity: 24,
        collectorAllocation: 10,
        artistAllocation: 10,
        laxAllocation: 4,
      },
    });
  });

  it("an open run's plan is ratio parts and has no counts", () => {
    expect(printRunPlanOf(OPEN)).toEqual({ editionType: "open", ratio: DEFAULT_OPEN_RATIO_FIELDS });
  });

  it("the default open ratio is 10 collector / 10 artist / 4 LAX", () => {
    expect(DEFAULT_OPEN_RATIO_FIELDS).toEqual({ collector: 10, artist: 10, lax: 4 });
  });

  it("an open run with counts filled in has no plan", () => {
    expect(planFindings({ ...OPEN, totalEditionQuantity: 24 })).toEqual([
      { field: "totalEditionQuantity", problem: "open_plan_filled" },
    ]);
    expect(printRunPlanOf({ ...OPEN, totalEditionQuantity: 24 })).toBeNull();
  });

  it("an unknown edition type has no plan", () => {
    expect(planFindings({ ...NUMBERED, editionType: "Limited" })).toEqual([
      { field: "editionType", problem: "unknown_edition_type" },
    ]);
    expect(printRunPlanOf({ ...NUMBERED, editionType: null })).toBeNull();
  });

  it("hands the ratio to the shop apportionment with the collector as the buyer", () => {
    expect(apportionmentRatioOf({ collector: 10, artist: 10, lax: 4 })).toEqual({
      buyer: 10,
      artist: 10,
      lax: 4,
    });
  });
});

describe("runOfferOf (the offer the order mirror checks SKUs against, PR 3c)", () => {
  it("reads the record's one size, one paper and the frames it offers", () => {
    expect(
      runOfferOf(GROUP, { printSize: "A2", printPaper: "COT", framesOffered: ["FRB", "UNF"] }),
    ).toEqual({ printGroupId: GROUP, size: "A2", paper: "COT", frames: ["FRB", "UNF"] });
  });

  it("is null while Zoho defines no size or paper, or one that is not a LAX code", () => {
    expect(runOfferOf(GROUP, { printSize: null, printPaper: "COT", framesOffered: [] })).toBeNull();
    expect(runOfferOf(GROUP, { printSize: "A2", printPaper: "", framesOffered: [] })).toBeNull();
    expect(runOfferOf(GROUP, { printSize: "A0", printPaper: "COT", framesOffered: [] })).toBeNull();
  });

  it("leaves out a frame that is not a LAX code, so a SKU with it is refused", () => {
    const offer = runOfferOf(GROUP, {
      printSize: "A2",
      printPaper: "COT",
      framesOffered: ["UNF", "GOLD"],
    });
    expect(offer?.frames).toEqual(["UNF"]);
    expect(skuOfferRefusal(`${GROUP}-A2-COT-UNF-COL`, offer as RunOffer)).toBeNull();
    expect(skuOfferRefusal(`${GROUP}-A2-COT-FRB-COL`, offer as RunOffer)).toBe("frame_not_offered");
  });
});
