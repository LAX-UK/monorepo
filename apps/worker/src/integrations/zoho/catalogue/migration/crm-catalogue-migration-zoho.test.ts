import { describe, expect, it } from "vitest";
import {
  CrmCatalogueMigrationZoho,
  MIGRATION_PRINT_RUN_FIELDS,
  migrationPageQuery,
  toCrmFields,
  toMigrationZohoRun,
} from "./crm-catalogue-migration-zoho.js";
import { framesOfListing } from "./drizzle-migration-lax-reader.js";
import { FakeZohoCrm } from "./fake-zoho-crm.fixture.js";

describe("Zoho side of the catalogue migration", () => {
  it("pages by id, never by offset, and stays within COQL's field limit", () => {
    expect(migrationPageQuery("Print_SKUs", ["id", "SKU"], null, 2)).toBe(
      "select id, SKU from Print_SKUs where id is not null order by id asc limit 0, 2",
    );
    expect(migrationPageQuery("Print_SKUs", ["id"], "7'1", 2)).toContain("where id > '7\\'1'");
    expect(MIGRATION_PRINT_RUN_FIELDS.length).toBeLessThanOrEqual(50);
  });

  it("reads Zoho's shapes: lookups, picklists, multi-select, currency and dates", () => {
    const run = toMigrationZohoRun({
      id: "7000000001",
      Linked_Original_Artwork: { id: "5000000001", name: "Harbour" },
      Run_Role: "-None-",
      Frames_Offered: ["UNF", "FRB"],
      Base_Price: "450.00",
      LAX_Price_Floor: 300,
      LAX_First_Sale: "2026-03-01",
      Total_Edition_Quantity: "24",
    });
    expect(run).toMatchObject({
      linkedOriginalArtwork: "5000000001",
      runRole: null,
      framesOffered: ["UNF", "FRB"],
      basePricePence: 45_000,
      laxPriceFloorPence: 30_000,
      laxFirstSale: "2026-03-01",
      totalEditionQuantity: 24,
    });
    expect(toMigrationZohoRun({ Name: "no id" })).toBeNull();
  });

  it("writes lookups as { id }, a multi-select as its list, and blanks as null", () => {
    expect(
      toCrmFields({
        Main_Print_Run: "7000000002",
        Linked_Print_Product_Group: "7000000003",
        Frames_Offered: ["UNF"],
        Total_Edition_Quantity: null,
        Run_Role: "Companion",
      }),
    ).toEqual({
      Main_Print_Run: { id: "7000000002" },
      Linked_Print_Product_Group: { id: "7000000003" },
      Frames_Offered: ["UNF"],
      Total_Edition_Quantity: null,
      Run_Role: "Companion",
    });
  });

  it("reads every record across pages, and writes by key so a rerun updates instead of duplicating", async () => {
    const crm = new FakeZohoCrm();
    for (let i = 0; i < 450; i += 1) crm.seed("Print_SKUs", { SKU: `S${i}` });
    const zoho = new CrmCatalogueMigrationZoho(crm);
    expect(await zoho.skus()).toHaveLength(450);

    const first = await zoho.upsertPrintRun(
      { LAX_Run_Ref: "R-1", Run_Role: "Companion" },
      "LAX_Run_Ref",
    );
    const again = await zoho.upsertPrintRun(
      { LAX_Run_Ref: "R-1", Print_Size: "A3" },
      "LAX_Run_Ref",
    );
    expect(again).toBe(first);
    expect(crm.records.Print_Products).toHaveLength(1);
    await expect(zoho.upsertPrintRun({ Run_Role: "Main" }, "Print_Group_ID")).rejects.toThrow(
      /without Print_Group_ID/,
    );
    crm.refuseNextWrite(first);
    await expect(zoho.updatePrintRun(first, { Print_Size: "A2" })).rejects.toThrow(
      /Print_Products not written/,
    );
  });
});

describe("framesOfListing (Frames_Offered seeded from LAX)", () => {
  it("offers unframed unless the listing is only ever sold framed, and each active frame option", () => {
    expect(framesOfListing({ framingMode: null, printFrame: null, offeredFrames: [] })).toEqual([
      "UNF",
    ]);
    expect(
      framesOfListing({
        framingMode: "unframed_or_framed",
        printFrame: "Unframed",
        offeredFrames: ["black_wood", "natural_oak", "gilt"],
      }),
    ).toEqual(["UNF", "FRB", "FRN"]);
    expect(
      framesOfListing({
        framingMode: "framed_only",
        printFrame: null,
        offeredFrames: ["white_wood"],
      }),
    ).toEqual(["FRW"]);
    expect(framesOfListing({ framingMode: null, printFrame: "FRB", offeredFrames: [] })).toEqual([
      "FRB",
    ]);
    // Framed by the artist, described in words: no code, so the run is blocked, never guessed.
    expect(
      framesOfListing({ framingMode: "framed_by_artist", printFrame: null, offeredFrames: [] }),
    ).toEqual([]);
  });

  it("offers the listing's own frame code whatever its framing mode, as the SKUs sold carry it", () => {
    // The order mirror sells these prints as `…-FRB-…` (listingFrameSkuCode), so the offer has FRB.
    expect(
      framesOfListing({ framingMode: "framed_by_artist", printFrame: "FRB", offeredFrames: [] }),
    ).toEqual(["FRB"]);
    expect(
      framesOfListing({ framingMode: "framed_only", printFrame: " frw ", offeredFrames: [] }),
    ).toEqual(["FRW"]);
    // Never sold unframed: a blank frame on a framed-only listing offers nothing unframed.
    expect(
      framesOfListing({ framingMode: "framed_only", printFrame: "Unframed", offeredFrames: [] }),
    ).toEqual([]);
  });
});
