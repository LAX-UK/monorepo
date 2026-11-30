import {
  type ArtworkRegisterEntry,
  type CodeRegistry,
  bidItemArtist,
} from "@auction/artwork-register-contracts";
import { describe, expect, it } from "vitest";
import { productListingQuery } from "../artwork/listing/zoho-listing-products.js";
import {
  type BidItemContext,
  type CatalogueBidProduct,
  assessBidItem,
  isBidItemRecord,
} from "./assess-bid-item.js";
import { catalogueModifiedFromQuery, catalogueRecordByIdQuery } from "./catalogue-coql.js";
import { T0, original, registerEntry } from "./catalogue-fixtures.js";
import { toCatalogueOriginal } from "./to-catalogue-records.js";

/** Fictional makers and items only. */
const registry: CodeRegistry = {
  artists: [],
  collections: [],
  makers: [{ code: "ACME", name: "Acme Watch Co" }],
};
const T1 = new Date(T0.getTime() + 60_000);

function watch(
  over: Partial<CatalogueBidProduct["bid"]> = {},
  rest: Partial<CatalogueBidProduct> = {},
) {
  return {
    ...original({
      id: "4700000000000000001",
      title: "Acme Diver 300",
      artist: null,
      modifiedAt: T1,
    }),
    dimensions: "40 mm",
    year: 1998,
    bid: {
      itemType: "Watch",
      maker: "Acme Watch Co",
      makerCode: "ACME",
      materials: "Steel",
      conditionSummary: null,
      provenance: null,
      restrictedMaterial: "None",
      proposedConsignor: null,
      fields: { Watch_Model: "Diver 300" },
      ...over,
    },
    ...rest,
  } as CatalogueBidProduct;
}

function registered(over: Partial<ArtworkRegisterEntry> = {}): ArtworkRegisterEntry {
  return registerEntry({
    zohoProductId: "4700000000000000001",
    stockCode: "LAX-OBJ-WAT-ACME-26-0003",
    kind: "object",
    title: "Acme Diver 300",
    artist: bidItemArtist("watch", "Acme Watch Co"),
    medium: null,
    dimensions: "40 mm",
    year: 1998,
    zohoPrice: "900.00",
    bidItem: {
      itemType: "watch",
      maker: "Acme Watch Co",
      details: {
        materials: "Steel",
        conditionSummary: null,
        provenance: null,
        fields: { Watch_Model: "Diver 300" },
      },
      proposedConsignor: null,
      restrictedMaterial: "None",
      restrictedMaterialCleared: null,
    },
    zohoModifiedAt: T0,
    ...over,
  });
}

function ctx(over: Partial<BidItemContext> = {}): BidItemContext {
  return { existing: null, registry, lotCreated: false, highestIssued: () => 2, now: T0, ...over };
}

describe("isBidItemRecord", () => {
  it("routes watches, jewellery, objects and unknown types to the Bid item path, Artwork not", () => {
    expect(isBidItemRecord(watch(), null)).toBe(true);
    expect(isBidItemRecord(watch({ itemType: "Handbag" }), null)).toBe(true);
    expect(isBidItemRecord(watch({ itemType: "Artwork" }), null)).toBe(false);
    expect(isBidItemRecord(watch({ itemType: null }), null)).toBe(false);
    // Zoho says Artwork for an item LAX holds as a Bid item: the Bid item path holds it.
    expect(isBidItemRecord(watch({ itemType: "Artwork" }), { kind: "object" })).toBe(true);
    // Bid item fields not read (ZOHO_BID_ITEMS_MODE off): always an original, as before.
    expect(isBidItemRecord(original(), null)).toBe(false);
  });
});

describe("assessBidItem", () => {
  it("creates a new watch with the next LAX-OBJ code for its category and maker", () => {
    const result = assessBidItem(watch(), ctx());
    expect(result).toMatchObject({
      outcome: "create",
      reason: "would_issue_stock_code",
      code: "LAX-OBJ-WAT-ACME-26-0003",
      holds: [],
    });
    expect(assessBidItem(watch({ makerCode: null }), ctx({ highestIssued: () => null })).code).toBe(
      "LAX-OBJ-WAT-GEN-26-0001",
    );
    expect(
      assessBidItem(
        watch({ itemType: "Object", makerCode: null }),
        ctx({ highestIssued: () => null }),
      ).code,
    ).toBe("LAX-OBJ-OBJ-GEN-26-0001");
  });

  it("still creates a watch with restricted material, carrying the hold that waits for a clearance", () => {
    const result = assessBidItem(watch({ restrictedMaterial: "Ivory" }), ctx());
    expect(result.outcome).toBe("create");
    expect(result.holds).toEqual([
      expect.objectContaining({
        reason: "restricted_material",
        waitsFor: "restricted_material_cleared",
      }),
    ]);
  });

  it("holds an unknown maker code or item type, and a typed stock code, creating nothing", () => {
    expect(assessBidItem(watch({ makerCode: "ZZZ" }), ctx())).toMatchObject({
      outcome: "hold",
      reason: "unknown_code",
    });
    expect(assessBidItem(watch({ itemType: "Handbag" }), ctx()).outcome).toBe("hold");
    expect(assessBidItem(watch({}, { stockCode: "LAX-OBJ-WAT-ACME-26-0099" }), ctx()).reason).toBe(
      "stock_code_typed",
    );
  });

  it("updates the Zoho-owned fields that differ, and is unchanged when none do", () => {
    const existing = registered();
    expect(assessBidItem(watch(), ctx({ existing }))).toMatchObject({ outcome: "unchanged" });
    const changed = assessBidItem(watch({ materials: "Gold", maker: "Acme" }), ctx({ existing }));
    expect(changed.outcome).toBe("update");
    expect(changed.detail.changes).toEqual(["artist", "bidDetails"]);
  });

  it("re-checks the same Zoho version (a LAX-side re-check) instead of calling it stale", () => {
    const existing = registered({ zohoModifiedAt: T1 });
    expect(assessBidItem(watch(), ctx({ existing })).outcome).toBe("unchanged");
    const newer = registered({ zohoModifiedAt: new Date(T1.getTime() + 1) });
    expect(assessBidItem(watch(), ctx({ existing: newer })).outcome).toBe("stale");
  });

  it("holds Item_Type changed after a lot, and between Artwork and a Bid item at any time", () => {
    const existing = registered();
    expect(assessBidItem(watch({ itemType: "Jewellery" }), ctx({ existing })).outcome).toBe(
      "update",
    );
    expect(
      assessBidItem(watch({ itemType: "Jewellery" }), ctx({ existing, lotCreated: true })).reason,
    ).toBe("item_type_locked");
    expect(assessBidItem(watch({ itemType: "Artwork" }), ctx({ existing })).reason).toBe(
      "item_type_locked",
    );
  });
});

describe("reading Bid item fields from Zoho", () => {
  it("asks Zoho for them only while Bid items are on, so an org without the fields reads as before", () => {
    expect(catalogueRecordByIdQuery("Products", "1")).not.toContain("Item_Type");
    expect(catalogueModifiedFromQuery("Products", T0, null)).not.toContain("Restricted_Material");
    const withBid = catalogueRecordByIdQuery("Products", "1", { bidItems: true });
    for (const field of [
      "Item_Type",
      "Maker_Code",
      "Restricted_Material",
      "Watch_Model",
      "Weight_kg",
    ]) {
      expect(withBid).toContain(field);
    }
    // COQL selects at most 50 fields.
    expect(withBid.split(" from ")[0]?.split(",").length).toBeLessThanOrEqual(50);
    expect(productListingQuery(["1"])).not.toContain("LAX_Consignor");
    expect(productListingQuery(["1"], { bidItems: true })).toContain("LAX_Consignor, LAX_Estimate");
  });

  it("reads picklists, numbers, multi-line text and the proposed consignor", () => {
    const read = toCatalogueOriginal(
      {
        id: "4700000000000000001",
        Product_Name: "Acme Diver 300",
        Modified_Time: T0.toISOString(),
        Item_Type: "Watch",
        Maker: " Acme Watch Co ",
        Maker_Code: "-None-",
        Restricted_Material: "None",
        Proposed_Consignor: { id: "C-1", name: "A. Client" },
        Case_Diameter_mm: "40",
        Movement: "Automatic",
        Service_History: "Serviced 2020\r\nServiced 2024",
      },
      new Map(),
      { bidItems: true },
    );
    expect(read?.bid).toEqual({
      itemType: "Watch",
      maker: "Acme Watch Co",
      makerCode: null,
      materials: null,
      conditionSummary: null,
      provenance: null,
      restrictedMaterial: "None",
      proposedConsignor: { zohoContactId: "C-1", name: "A. Client" },
      fields: {
        Case_Diameter_mm: 40,
        Movement: "Automatic",
        Service_History: "Serviced 2020\nServiced 2024",
      },
    });
    expect(toCatalogueOriginal({ id: "1", Product_Name: "x" }, new Map())?.bid).toBeUndefined();
  });
});
