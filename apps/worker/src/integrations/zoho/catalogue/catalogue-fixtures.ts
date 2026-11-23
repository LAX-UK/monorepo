import type { ArtworkRegisterEntry } from "@auction/artwork-register-contracts";
import type { CatalogueOriginal, CataloguePrintRun } from "./catalogue-records.js";
import type { PrintRunListing } from "./print-run-lax-facts.js";

/** Test data for the catalogue sync. Fictional artists and works only. */
export const T0 = new Date("2026-11-23T09:00:00.000Z");
export const ORIGINAL_ZOHO_ID = "4500000000000000101";
export const MAIN_RUN_ID = "4600000000000000201";
export const COMPANION_RUN_ID = "4600000000000000202";
export const ARTIST_ZOHO_ID = "4400000000000000301";

export function registerEntry(overrides: Partial<ArtworkRegisterEntry> = {}): ArtworkRegisterEntry {
  return {
    id: "00000000-0000-4000-8000-0000000000a1",
    zohoProductId: ORIGINAL_ZOHO_ID,
    stockCode: "LAX-ORI-QZ-GAC-26-0007",
    kind: "original",
    sourceOriginalId: null,
    title: "Quiet Harbour",
    artist: { zohoArtistId: ARTIST_ZOHO_ID, name: "Test Painter", code: "QZ" },
    medium: "Oil on canvas",
    dimensions: "60 x 80 cm",
    year: 2026,
    imageRefs: [],
    catalogueStatus: "Available",
    zohoPrice: "1200.00",
    offer: { state: "held", ref: null },
    zohoModifiedAt: T0,
    createdAt: T0,
    updatedAt: T0,
    version: 1,
    ...overrides,
  };
}

export function printRun(overrides: Partial<CataloguePrintRun> = {}): CataloguePrintRun {
  return {
    id: MAIN_RUN_ID,
    modifiedAt: T0,
    name: "Quiet Harbour (prints)",
    linkedOriginalArtwork: ORIGINAL_ZOHO_ID,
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
    framesOffered: ["UNF", "FRB"],
    basePricePence: 45_000,
    printGroupId: null,
    runRef: null,
    ...overrides,
  };
}

export function listing(overrides: Partial<PrintRunListing> = {}): PrintRunListing {
  return {
    artworkId: "00000000-0000-4000-8000-0000000000b1",
    title: "Quiet Harbour (prints)",
    runKind: "limited",
    runSize: 24,
    allocBuyer: 10,
    allocArtist: 10,
    allocLax: 4,
    printSize: "A2",
    printPaper: "COT",
    printPricePence: 45_000,
    printPriceFloorPence: 30_000,
    ...overrides,
  };
}

export function original(overrides: Partial<CatalogueOriginal> = {}): CatalogueOriginal {
  return {
    id: "4500000000000000111",
    modifiedAt: T0,
    title: "Evening Field",
    stockCode: null,
    collectionCode: "GAC",
    artist: { id: ARTIST_ZOHO_ID, name: "Test Painter", code1: "QZ", code2: null },
    medium: "Oil on canvas",
    dimensions: "50 x 50 cm",
    status: "Available",
    year: 2026,
    unitPrice: 900,
    ...overrides,
  };
}
