import { describe, expect, it } from "vitest";
import {
  type CodeRegistry,
  EMPTY_CODE_REGISTRY,
  checkNewArtistCode,
  checkNewCollectionCode,
  checkNewMakerCode,
  registryChangeRefusals,
} from "./code-registry.js";
import { BID_ITEM_TYPES, itemTypeFromZoho, objectCategoryCode } from "./item-type.js";
import {
  GENERIC_MAKER_CODE,
  formatObjectStockCode,
  isObjectStockCode,
  makerSegment,
  nextObjectStockCode,
  objectSeries,
  parseObjectStockCode,
} from "./object-stock-code.js";
import { isSkuInOffer } from "./print-run.js";
import { buildPrintSku, formatEditionIdentifier, formatEditionLabel } from "./print-sku.js";
import {
  EDITION_QR_SEPARATOR,
  editionQrContent,
  looksLikeUrl,
  stockCodeQrContent,
} from "./qr-content.js";
import {
  StockCodeError,
  nextStockCode,
  parseStockCode,
  printCodeForOriginal,
} from "./stock-code.js";

/*
 * Rules 1 to 6 of the owners' ID conventions (section 10 of the catalogue-master design), plus the
 * Bid item code (10.3), each as the contracts now hold them.
 */

const REGISTRY: CodeRegistry = {
  artists: [{ code: "MP", zohoArtistId: "artist-1", name: "Test Artist" }],
  collections: [{ artistCode: "MP", code: "GAC", name: "Garden" }],
  makers: [{ code: "ACME", name: "Acme Watches" }],
};

describe("rule 1: artist code, 2 to 3 letters, unique", () => {
  it("accepts a new 2 or 3 letter code for an artist without one", () => {
    expect(
      checkNewArtistCode(REGISTRY, { code: "AB", zohoArtistId: "artist-2", name: "B" }),
    ).toBeNull();
    expect(
      checkNewArtistCode(REGISTRY, { code: "ABC", zohoArtistId: "artist-2", name: "B" }),
    ).toBeNull();
  });

  it.each(["A", "ABCD", "ab", "A1"])("refuses %s", (code) => {
    expect(
      checkNewArtistCode(REGISTRY, { code, zohoArtistId: "artist-2", name: "B" })?.reason,
    ).toBe("invalid_code");
  });

  it("refuses a code already used, and a second code for the same artist", () => {
    expect(
      checkNewArtistCode(REGISTRY, { code: "MP", zohoArtistId: "artist-2", name: "B" })?.reason,
    ).toBe("code_taken");
    expect(
      checkNewArtistCode(REGISTRY, { code: "XY", zohoArtistId: "artist-1", name: "A" })?.reason,
    ).toBe("artist_already_coded");
  });
});

describe("rule 2: collection code, 2 to 4 characters, unique within the artist", () => {
  it("accepts a new code, and the same code under another artist", () => {
    const registry = {
      ...REGISTRY,
      artists: [...REGISTRY.artists, { code: "AB", zohoArtistId: "artist-2", name: "B" }],
    };
    expect(
      checkNewCollectionCode(registry, { artistCode: "MP", code: "SEA1", name: "Sea" }),
    ).toBeNull();
    expect(
      checkNewCollectionCode(registry, { artistCode: "AB", code: "GAC", name: "Garden" }),
    ).toBeNull();
  });

  it("refuses a code taken within the artist, a bad shape and an unknown artist", () => {
    expect(
      checkNewCollectionCode(REGISTRY, { artistCode: "MP", code: "GAC", name: "x" })?.reason,
    ).toBe("code_taken");
    expect(
      checkNewCollectionCode(REGISTRY, { artistCode: "MP", code: "G", name: "x" })?.reason,
    ).toBe("invalid_code");
    expect(
      checkNewCollectionCode(REGISTRY, { artistCode: "MP", code: "GARDEN", name: "x" })?.reason,
    ).toBe("invalid_code");
    expect(
      checkNewCollectionCode(REGISTRY, { artistCode: "ZZ", code: "GAC", name: "x" })?.reason,
    ).toBe("unknown_artist");
  });
});

describe("registries: never renamed or reused", () => {
  it("allows adding entries", () => {
    const after: CodeRegistry = {
      ...REGISTRY,
      makers: [...REGISTRY.makers, { code: "BETA", name: "Beta" }],
    };
    expect(registryChangeRefusals(REGISTRY, after)).toEqual([]);
    expect(registryChangeRefusals(EMPTY_CODE_REGISTRY, REGISTRY)).toEqual([]);
  });

  it("refuses a rename of any entry", () => {
    const after: CodeRegistry = {
      artists: [{ code: "MP", zohoArtistId: "artist-1", name: "Renamed" }],
      collections: [{ artistCode: "MP", code: "GAC", name: "Renamed" }],
      makers: [{ code: "ACME", name: "Renamed" }],
    };
    expect(registryChangeRefusals(REGISTRY, after).map((r) => r.reason)).toEqual([
      "entry_changed",
      "entry_changed",
      "entry_changed",
    ]);
  });

  it("refuses moving an artist code to another Zoho artist", () => {
    const after = {
      ...REGISTRY,
      artists: [{ code: "MP", zohoArtistId: "artist-9", name: "Test Artist" }],
    };
    expect(registryChangeRefusals(REGISTRY, after).map((r) => r.reason)).toEqual(["entry_changed"]);
  });

  it("refuses removing an entry, so its code can never be reused", () => {
    expect(registryChangeRefusals(REGISTRY, EMPTY_CODE_REGISTRY).map((r) => r.reason)).toEqual([
      "entry_removed",
      "entry_removed",
      "entry_removed",
    ]);
  });

  it("maker codes: 2 to 4 capitals or digits, unique, GEN reserved", () => {
    expect(checkNewMakerCode(REGISTRY, { code: "R2", name: "R" })).toBeNull();
    expect(checkNewMakerCode(REGISTRY, { code: "ACME", name: "x" })?.reason).toBe("code_taken");
    expect(checkNewMakerCode(REGISTRY, { code: "GEN", name: "x" })?.reason).toBe("reserved_code");
    expect(checkNewMakerCode(REGISTRY, { code: "acme", name: "x" })?.reason).toBe("invalid_code");
    expect(checkNewMakerCode(REGISTRY, { code: "LONGER", name: "x" })?.reason).toBe("invalid_code");
  });
});

describe("rule 3: original stock number, QR holds the stock number only", () => {
  it("issues LAX-ORI-<ART>-<COL>-<YY>-<####>", () => {
    expect(nextStockCode({ kind: "original", artist: "MP", second: "GAC", year: 26 }, 36)).toBe(
      "LAX-ORI-MP-GAC-26-0037",
    );
  });

  it("the QR content is the stock number, exactly", () => {
    expect(stockCodeQrContent("LAX-ORI-MP-GAC-26-0037")).toBe("LAX-ORI-MP-GAC-26-0037");
  });

  it.each([
    "https://lax.art/a/LAX-ORI-MP-GAC-26-0037",
    "www.example.com",
    "LAX-ORI-MP-GAC-26-0037?x=1",
    "Harbour at dusk",
    "",
  ])("never builds QR content from %j", (value) => {
    expect(stockCodeQrContent(value)).toBeNull();
  });
});

describe("rule 4: print group ID mirrors the original", () => {
  it("is LAX-PRT with the original's parts", () => {
    expect(printCodeForOriginal("LAX-ORI-MP-GAC-26-0037")).toBe("LAX-PRT-MP-GAC-26-0037");
    expect(stockCodeQrContent("LAX-PRT-MP-GAC-26-0037")).toBe("LAX-PRT-MP-GAC-26-0037");
  });
});

describe("rule 5: print SKU, and the run's offer", () => {
  it("is <PRINTGROUP>-<SIZE>-<PAPER>-<FRAME>-<ALLOC>, and only offered parts are sold", () => {
    const sku = buildPrintSku({
      groupCode: "LAX-PRT-MP-GAC-26-0037",
      size: "A3",
      paper: "COT",
      frame: "FRB",
      allocation: "ART",
    });
    expect(sku).toBe("LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART");
    const offer = {
      printGroupId: "LAX-PRT-MP-GAC-26-0037",
      size: "A3",
      paper: "COT",
      frames: ["FRB"],
    } as const;
    expect(isSkuInOffer(sku as string, offer)).toBe(true);
    expect(isSkuInOffer("LAX-PRT-MP-GAC-26-0037-A3-COT-FRW-ART", offer)).toBe(false);
  });
});

describe("rule 6: edition identifier ED ##/TOTAL and its QR", () => {
  it("is ED ##/TOTAL up to 99, the same as formatEditionLabel", () => {
    for (const [n, total] of [
      [7, 25],
      [1, 5],
      [99, 99],
    ] as const) {
      expect(formatEditionIdentifier(n, total)).toBe(formatEditionLabel(n, total));
    }
    expect(formatEditionIdentifier(7, 25)).toBe("ED 07/25");
  });

  it("above 99, pads both numbers to the run size's digits", () => {
    expect(formatEditionIdentifier(7, 120)).toBe("ED 007/120");
    expect(formatEditionIdentifier(120, 120)).toBe("ED 120/120");
    expect(formatEditionIdentifier(42, 1000)).toBe("ED 0042/1000");
  });

  it("leaves formatEditionLabel returning null above 99", () => {
    expect(formatEditionLabel(7, 120)).toBeNull();
  });

  it.each([
    [0, 25],
    [26, 25],
    [7.5, 25],
    [-1, 25],
    [Number.NaN, 25],
    [1, Number.POSITIVE_INFINITY],
  ])("is null for %s of %s", (n, total) => {
    expect(formatEditionIdentifier(n, total)).toBeNull();
  });

  it("the QR content is '<SKU> | ED ##/TOTAL'", () => {
    const sku = "LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART";
    expect(EDITION_QR_SEPARATOR).toBe(" | ");
    expect(editionQrContent(sku, 7, 25)).toBe("LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART | ED 07/25");
    expect(editionQrContent(sku, 7, 120)).toBe(
      "LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART | ED 007/120",
    );
  });

  it("never builds edition QR content from a URL, free text or a number past the run", () => {
    expect(editionQrContent("https://lax.art/p/1", 7, 25)).toBeNull();
    expect(editionQrContent("Print of Harbour", 7, 25)).toBeNull();
    expect(editionQrContent("LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART", 26, 25)).toBeNull();
  });

  it("no QR content LAX builds looks like a URL", () => {
    const contents = [
      stockCodeQrContent("LAX-ORI-MP-GAC-26-0037"),
      stockCodeQrContent("LAX-OBJ-WAT-GEN-26-0001"),
      editionQrContent("LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART", 7, 25),
      editionQrContent("LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART", 100, 150),
    ];
    for (const content of contents) {
      expect(content).not.toBeNull();
      expect(looksLikeUrl(content as string)).toBe(false);
    }
    expect(looksLikeUrl("https://lax.art")).toBe(true);
    expect(looksLikeUrl("www.lax.art")).toBe(true);
  });
});

describe("10.3: Bid item code LAX-OBJ-{WAT|JWL|OBJ}-{Maker_Code or GEN}-{YY}-{NNNN}", () => {
  it("maps each Bid item type to its category code", () => {
    expect(BID_ITEM_TYPES.map(objectCategoryCode)).toEqual(["WAT", "JWL", "OBJ"]);
  });

  it("reads Item_Type from Zoho, blank as Artwork, unknown as null", () => {
    expect(itemTypeFromZoho("Watch")).toBe("watch");
    expect(itemTypeFromZoho("Jewellery")).toBe("jewellery");
    expect(itemTypeFromZoho("Object")).toBe("object");
    expect(itemTypeFromZoho("Artwork")).toBe("artwork");
    expect(itemTypeFromZoho(null)).toBe("artwork");
    expect(itemTypeFromZoho("Handbag")).toBeNull();
  });

  it("uses the maker code, or GEN when there is none", () => {
    expect(makerSegment("ACME")).toBe("ACME");
    expect(makerSegment(null)).toBe(GENERIC_MAKER_CODE);
    expect(makerSegment(" ")).toBe("GEN");
  });

  it("issues and reads the code", () => {
    const code = nextObjectStockCode(
      { category: "WAT", maker: makerSegment(null), year: 26 },
      null,
    );
    expect(code).toBe("LAX-OBJ-WAT-GEN-26-0001");
    expect(parseObjectStockCode(code)).toEqual({
      category: "WAT",
      maker: "GEN",
      year: 26,
      number: 1,
    });
    expect(formatObjectStockCode({ category: "JWL", maker: "ACME", year: 7, number: 12 })).toBe(
      "LAX-OBJ-JWL-ACME-07-0012",
    );
    expect(isObjectStockCode("LAX-OBJ-OBJ-R2-26-9999")).toBe(true);
  });

  it("numbers run per category and maker and never wrap", () => {
    expect(nextObjectStockCode({ category: "OBJ", maker: "GEN", year: 27 }, 41)).toBe(
      "LAX-OBJ-OBJ-GEN-27-0042",
    );
    expect(() => nextObjectStockCode({ category: "OBJ", maker: "GEN", year: 27 }, 9999)).toThrow(
      StockCodeError,
    );
  });

  it("refuses an unknown category, a bad maker code or year", () => {
    expect(() =>
      formatObjectStockCode({ category: "BAG" as never, maker: "GEN", year: 26, number: 1 }),
    ).toThrow(StockCodeError);
    expect(() =>
      formatObjectStockCode({ category: "WAT", maker: "acme", year: 26, number: 1 }),
    ).toThrow(StockCodeError);
    expect(() =>
      formatObjectStockCode({ category: "WAT", maker: "GEN", year: 100, number: 1 }),
    ).toThrow(StockCodeError);
    expect(parseObjectStockCode("LAX-OBJ-BAG-GEN-26-0001")).toBeNull();
    expect(parseObjectStockCode("LAX-OBJ-WAT-GEN-26-0000")).toBeNull();
  });

  it("reads as a register stock code of kind object, without changing originals and prints", () => {
    // Wired in PR 5: the register issues and reads Bid item codes in the same shape.
    expect(parseStockCode("LAX-OBJ-WAT-GEN-26-0001")).toEqual({
      kind: "object",
      artist: "WAT",
      second: "GEN",
      year: 26,
      number: 1,
    });
    expect(parseStockCode("LAX-ORI-MP-GAC-26-0037")?.kind).toBe("original");
    expect(parseStockCode("LAX-PRI-MP-GAC-26-0037")?.kind).toBe("print");
    expect(() => printCodeForOriginal("LAX-OBJ-WAT-GEN-26-0001")).toThrow(StockCodeError);
  });

  it("issues through the same series rules: a known category and a maker code", () => {
    expect(nextStockCode({ kind: "object", artist: "JWL", second: "CAR", year: 26 }, 6)).toBe(
      "LAX-OBJ-JWL-CAR-26-0007",
    );
    expect(() =>
      nextStockCode({ kind: "object", artist: "MP", second: "GEN", year: 26 }, null),
    ).toThrow(StockCodeError);
    expect(objectSeries({ category: "WAT", maker: "GEN" })).toEqual({
      kind: "object",
      artist: "WAT",
      second: "GEN",
    });
  });
});
