import { describe, expect, it } from "vitest";
import { FIELD_OWNERS } from "./field-ownership.js";
import { ITEM_TYPES } from "./item-type.js";
import {
  LAX_RECORD_FIELDS,
  ZOHO_CATALOGUE_MODULES,
  ZOHO_FIELD_OWNERSHIP,
  ZOHO_FULFILMENT_MODULES,
  ZOHO_STAFF_READ_ONLY_MODULES,
  isFromZoho,
  newZohoFields,
  printProductsFieldOwner,
  unconfirmedZohoApiNames,
  zohoFieldOwner,
  zohoFieldRule,
  zohoFieldsFor,
  zohoFieldsOwnedBy,
} from "./zoho-field-ownership.js";

/*
 * Each table below is one table of section 1 of the catalogue-master design, row by row:
 * [Zoho field, owner, new field]. Z = zoho, L = lax, G = guarded.
 */
type Row = readonly [field: string, owner: "zoho" | "lax" | "guarded", isNew: boolean];

const PRODUCTS_ORIGINALS: readonly Row[] = [
  ["Product_Name", "zoho", false],
  ["Artist", "zoho", false],
  ["Medium", "zoho", false],
  ["Dimensions", "zoho", false],
  ["Year", "zoho", false],
  ["Unit_Price", "zoho", false],
  ["Record_Image", "zoho", false],
  ["Collection_Code", "zoho", true],
  ["Reference_Stock_Code", "lax", false],
  ["Status", "guarded", false],
  ["LAX_Listing", "lax", false],
  ["LAX_Listing_Detail", "lax", false],
  ["LAX_Listing_Link", "lax", false],
  ["LAX_Listing_Updated", "lax", false],
  ["LAX_Location", "lax", false],
  ["Item_Type", "zoho", true],
  ["LAX_Sync_State", "lax", true],
  ["LAX_Sync_Issue", "lax", true],
];

const PRODUCTS_BID_ITEMS: readonly Row[] = [
  ["Product_Name", "zoho", false],
  ["Year", "zoho", false],
  ["Dimensions", "zoho", false],
  ["Unit_Price", "zoho", false],
  ["Record_Image", "zoho", false],
  ["Materials", "zoho", true],
  ["Item_Type", "zoho", true],
  ["Maker", "zoho", true],
  ["Maker_Code", "zoho", true],
  ["Condition_Summary", "zoho", true],
  ["Provenance", "zoho", true],
  ["Restricted_Material", "zoho", true],
  ["LAX_Consignor", "lax", true],
  ["Proposed_Consignor", "zoho", true],
  ["Reference_Stock_Code", "lax", false],
  ["Status", "guarded", false],
  ["LAX_Listing", "lax", false],
  ["LAX_Listing_Detail", "lax", false],
  ["LAX_Listing_Link", "lax", false],
  ["LAX_Listing_Updated", "lax", false],
  ["LAX_Location", "lax", false],
  ["LAX_Sync_Issue", "lax", true],
  ["LAX_Estimate", "lax", true],
  ["LAX_Sync_State", "lax", true],
];

const CATEGORY_FIELDS = {
  watch: [
    "Watch_Model",
    "Watch_Reference",
    "Serial_Number",
    "Movement",
    "Case_Material",
    "Case_Diameter_mm",
    "Bracelet_Strap",
    "Box_And_Papers",
    "Service_History",
  ],
  jewellery: [
    "Jewellery_Type",
    "Metal",
    "Hallmark",
    "Gemstones",
    "Total_Carat_Weight",
    "Gem_Certificate",
    "Ring_Size",
    "Weight_g",
  ],
  object: ["Object_Type", "Period", "Origin", "Marks", "Weight_kg"],
} as const;

/** [field, owner after the flip, new, owner today (null: does not exist today)]. */
const PRINT_PRODUCTS: readonly (readonly [...Row, "zoho" | "lax" | null])[] = [
  ["Name", "zoho", false, "zoho"],
  ["Linked_Original_Artwork", "zoho", false, "lax"],
  ["Run_Role", "zoho", true, null],
  ["Main_Print_Run", "zoho", true, null],
  ["Edition_Type", "zoho", false, "lax"],
  ["Total_Edition_Quantity", "zoho", false, "lax"],
  ["Collector_Allocation", "zoho", false, "lax"],
  ["Artist_Allocation", "zoho", false, "lax"],
  ["LAX_Allocation", "zoho", false, "lax"],
  ["Open_Ratio_Collector", "zoho", true, null],
  ["Open_Ratio_Artist", "zoho", true, null],
  ["Open_Ratio_LAX", "zoho", true, null],
  ["Print_Size", "zoho", true, null],
  ["Print_Paper", "zoho", true, null],
  ["Frames_Offered", "zoho", true, null],
  ["Base_Price", "zoho", true, null],
  ["Proofs_AP", "zoho", true, null],
  ["Proofs_PP", "zoho", true, null],
  ["Proofs_HC", "zoho", true, null],
  ["Proofs_BAT", "zoho", true, null],
  ["Print_Group_ID", "lax", false, "lax"],
  ["LAX_Run_Ref", "lax", true, null],
  ["Print_Sold", "lax", false, "lax"],
  ["LAX_Listing", "lax", true, null],
  ["LAX_Listing_Link", "lax", true, null],
  ["LAX_Listing_Updated", "lax", true, null],
  ["LAX_Stock_Available", "lax", true, null],
  ["LAX_First_Sale", "lax", true, null],
  ["LAX_Highest_Number_Allocated", "lax", true, null],
  ["LAX_Allocated_COL", "lax", true, null],
  ["LAX_Allocated_ART", "lax", true, null],
  ["LAX_Allocated_LAX", "lax", true, null],
  ["LAX_Price_Floor", "lax", true, null],
  ["LAX_Sync_State", "lax", true, null],
  ["LAX_Sync_Issue", "lax", true, null],
  ["LAX_Edition_Facts", "lax", true, null],
];

const EDITION_LEDGERS: readonly Row[] = [
  ["LAX_Mirror_Key", "lax", false],
  ["Linked_Print_Product_Group", "lax", false],
  ["Total_Edition", "lax", false],
  ["Assigned_To_Client", "lax", false],
  ["Assigned_To_Artist", "lax", false],
  ["Assigned_To_LAX", "lax", false],
  ["Print_Sold", "lax", false],
  ["Held_For_Collector", "lax", true],
];

const PRINT_SKUS: readonly Row[] = [
  ["SKU", "lax", false],
  ["Linked_Print_Product_Group", "lax", false],
  ["Size", "lax", false],
  ["Paper", "lax", false],
  ["Frame", "lax", false],
  ["Allocation_Bucket", "lax", false],
  ["Edition_Type", "lax", false],
];

describe("1.1 Products: originals", () => {
  it.each(PRODUCTS_ORIGINALS)("%s is owned by %s (new: %s)", (field, owner, isNew) => {
    expect(zohoFieldOwner("Products", field)).toBe(owner);
    expect(zohoFieldRule("Products", field)?.isNew).toBe(isNew);
    expect(zohoFieldsFor("Products", "artwork")).toContain(field);
  });

  it("an original has exactly the fields of 1.1", () => {
    expect([...zohoFieldsFor("Products", "artwork")].sort()).toEqual(
      PRODUCTS_ORIGINALS.map(([field]) => field).sort(),
    );
  });
});

describe("1.2 Products: Bid items", () => {
  for (const itemType of ["watch", "jewellery", "object"] as const) {
    it.each(PRODUCTS_BID_ITEMS)(
      `${itemType}: %s is owned by %s (new: %s)`,
      (field, owner, isNew) => {
        expect(zohoFieldOwner("Products", field)).toBe(owner);
        expect(zohoFieldRule("Products", field)?.isNew).toBe(isNew);
        expect(zohoFieldsFor("Products", itemType)).toContain(field);
      },
    );

    it(`${itemType}: the fields of 1.2 plus its own category fields (section 5), nothing else`, () => {
      const expected = [
        ...PRODUCTS_BID_ITEMS.map(([field]) => field),
        ...CATEGORY_FIELDS[itemType],
      ];
      expect([...zohoFieldsFor("Products", itemType)].sort()).toEqual(expected.sort());
      for (const field of CATEGORY_FIELDS[itemType]) {
        expect(zohoFieldOwner("Products", field)).toBe("zoho");
        expect(zohoFieldRule("Products", field)?.isNew).toBe(true);
      }
    });
  }

  it("Artist and Medium are not reused for Bid items; Maker replaces Artist", () => {
    for (const itemType of ["watch", "jewellery", "object"] as const) {
      const fields = zohoFieldsFor("Products", itemType);
      expect(fields).not.toContain("Artist");
      expect(fields).not.toContain("Medium");
      expect(fields).not.toContain("Collection_Code");
      expect(fields).toContain("Maker");
    }
    expect(zohoFieldsFor("Products", "artwork")).not.toContain("Maker");
  });

  it("LAX owns the consignor; Zoho only proposes one", () => {
    expect(zohoFieldOwner("Products", "LAX_Consignor")).toBe("lax");
    expect(zohoFieldOwner("Products", "Proposed_Consignor")).toBe("zoho");
  });
});

describe("1.3 Print_Products: print runs", () => {
  it.each(PRINT_PRODUCTS)(
    "%s is owned by %s after the flip (new: %s; today: %s)",
    (field, owner, isNew, today) => {
      expect(zohoFieldOwner("Print_Products", field)).toBe(owner);
      expect(zohoFieldRule("Print_Products", field)?.isNew).toBe(isNew);
      expect(printProductsFieldOwner(field as never, "zoho")).toBe(owner);
      expect(printProductsFieldOwner(field as never, "lax")).toBe(today);
    },
  );

  it("has exactly the fields of 1.3", () => {
    expect([...zohoFieldsFor("Print_Products")].sort()).toEqual(
      PRINT_PRODUCTS.map(([field]) => field).sort(),
    );
  });
});

describe("1.4 Edition_Ledgers and 1.5 Print_SKUs: LAX-owned, read-only for staff", () => {
  it.each(EDITION_LEDGERS)("Edition_Ledgers.%s is owned by %s (new: %s)", (field, owner, isNew) => {
    expect(zohoFieldOwner("Edition_Ledgers", field)).toBe(owner);
    expect(zohoFieldRule("Edition_Ledgers", field)?.isNew).toBe(isNew);
  });

  it.each(PRINT_SKUS)("Print_SKUs.%s is owned by %s (new: %s)", (field, owner, isNew) => {
    expect(zohoFieldOwner("Print_SKUs", field)).toBe(owner);
    expect(zohoFieldRule("Print_SKUs", field)?.isNew).toBe(isNew);
  });

  it("each module has exactly the fields of its table, and staff may only read them", () => {
    expect([...zohoFieldsFor("Edition_Ledgers")].sort()).toEqual(
      EDITION_LEDGERS.map(([f]) => f).sort(),
    );
    expect([...zohoFieldsFor("Print_SKUs")].sort()).toEqual(PRINT_SKUS.map(([f]) => f).sort());
    expect(ZOHO_STAFF_READ_ONLY_MODULES).toEqual(["Edition_Ledgers", "Print_SKUs"]);
    expect(zohoFieldsOwnedBy("zoho", "Edition_Ledgers")).toEqual([]);
    expect(zohoFieldsOwnedBy("zoho", "Print_SKUs")).toEqual([]);
  });
});

describe("1.6 Framing_Jobs, Dispatch_Fulfilments", () => {
  it("are not catalogue modules and keep their existing rules", () => {
    expect(ZOHO_FULFILMENT_MODULES).toEqual(["Framing_Jobs", "Dispatch_Fulfilments"]);
    for (const module of ZOHO_FULFILMENT_MODULES) {
      expect(ZOHO_CATALOGUE_MODULES as readonly string[]).not.toContain(module);
    }
  });
});

describe("1.7 LAX side: copies from Zoho are read-only in LAX", () => {
  const rows = [
    [
      "artwork_register",
      ["title", "artist", "maker", "itemType", "categoryDetails"],
      ["stockCode", "consignor", "holds"],
    ],
    ["shop_artwork_original", ["title", "artist", "year"], ["price", "description", "seo"]],
    [
      "shop_artwork_prints",
      ["runRole", "runKind", "runSize", "openRatio", "printSize", "printPaper", "printPricePence"],
      ["printPriceFloorPence", "editionFacts", "openRunBatches"],
    ],
    ["shop_edition", [], ["editionNumber", "allocation", "storageLocation"]],
    ["lot", ["title", "maker", "categoryDetails"], ["estimate", "reserve", "conditionReport"]],
  ] as const;

  it.each(rows)("%s", (record, fromZoho, laxOwned) => {
    for (const field of fromZoho) expect(isFromZoho(record, field)).toBe(true);
    for (const field of laxOwned) expect(isFromZoho(record, field)).toBe(false);
  });

  it("no LAX field is both a copy from Zoho and LAX-owned", () => {
    for (const { fromZoho, laxOwned } of Object.values(LAX_RECORD_FIELDS)) {
      const own = new Set<string>(laxOwned);
      expect(fromZoho.filter((field) => own.has(field))).toEqual([]);
    }
  });
});

describe("rule 1: one owner per field; Status is the one guarded field", () => {
  it("every field of every module has exactly one owner", () => {
    for (const module of ZOHO_CATALOGUE_MODULES) {
      for (const field of zohoFieldsFor(module)) {
        expect(["zoho", "lax", "guarded"]).toContain(zohoFieldOwner(module, field));
      }
    }
  });

  it("only Products.Status is guarded", () => {
    const guarded = ZOHO_CATALOGUE_MODULES.flatMap((module) =>
      zohoFieldsOwnedBy("guarded", module).map((field) => `${module}.${field}`),
    );
    expect(guarded).toEqual(["Products.Status"]);
  });

  it("every LAX_* field and every identity code is LAX-owned", () => {
    for (const module of ZOHO_CATALOGUE_MODULES) {
      for (const field of zohoFieldsFor(module)) {
        if (field.startsWith("LAX_") && field !== "LAX_Allocation") {
          expect(zohoFieldOwner(module, field)).toBe("lax");
        }
      }
    }
    expect(zohoFieldOwner("Products", "Reference_Stock_Code")).toBe("lax");
    expect(zohoFieldOwner("Print_Products", "Print_Group_ID")).toBe("lax");
    expect(zohoFieldOwner("Print_Products", "LAX_Run_Ref")).toBe("lax");
    expect(zohoFieldOwner("Print_SKUs", "SKU")).toBe("lax");
  });

  it("LAX_Allocation is the plan for LAX's prints, owned by Zoho (not a LAX_* write)", () => {
    expect(zohoFieldOwner("Print_Products", "LAX_Allocation")).toBe("zoho");
  });

  it("every Products field belongs to at least one item type", () => {
    for (const field of zohoFieldsFor("Products")) {
      expect(ITEM_TYPES.some((type) => zohoFieldsFor("Products", type).includes(field))).toBe(true);
    }
  });

  it("an unknown field has no owner", () => {
    expect(zohoFieldOwner("Products", "Not_A_Field")).toBeNull();
    expect(zohoFieldOwner("Products", "toString")).toBeNull();
  });

  it("lists the fields a Zoho admin must create", () => {
    expect(newZohoFields("Edition_Ledgers")).toEqual(["Held_For_Collector"]);
    expect(newZohoFields("Print_SKUs")).toEqual([]);
    expect(newZohoFields("Products")).toContain("Item_Type");
  });

  it("leaves the register field owners unchanged", () => {
    expect(FIELD_OWNERS.stockCode).toBe("lax");
    expect(Object.keys(ZOHO_FIELD_OWNERSHIP)).toEqual([
      "Products",
      "Print_Products",
      "Edition_Ledgers",
      "Print_SKUs",
      "Artists",
    ]);
  });
});

describe("10.2 Artists: the artist code is LAX's", () => {
  it("Artist_Code1 is written by LAX and Artist_Code2 is retired, so neither has a Zoho writer", () => {
    expect(zohoFieldsFor("Artists")).toEqual(["Artist_Code1", "Artist_Code2"]);
    expect(zohoFieldOwner("Artists", "Artist_Code1")).toBe("lax");
    expect(zohoFieldRule("Artists", "Artist_Code1")?.retired).toBeUndefined();
    expect(zohoFieldRule("Artists", "Artist_Code2")).toEqual(
      expect.objectContaining({ owner: "lax", retired: true }),
    );
    expect(zohoFieldsOwnedBy("zoho", "Artists")).toEqual([]);
    expect(newZohoFields("Artists")).toEqual([]);
  });
});

describe("API names the design leaves to confirm", () => {
  it("flags Record_Image, Proposed_Consignor and the Print_Products Name, and nothing else", () => {
    expect(unconfirmedZohoApiNames("Products")).toEqual(["Record_Image", "Proposed_Consignor"]);
    expect(unconfirmedZohoApiNames("Print_Products")).toEqual(["Name"]);
    for (const module of ["Edition_Ledgers", "Print_SKUs", "Artists"] as const) {
      expect(unconfirmedZohoApiNames(module)).toEqual([]);
    }
  });
});
