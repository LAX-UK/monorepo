import { describe, expect, it } from "vitest";
import { auctionOfferBlockers } from "./auction-offer.js";
import {
  BID_CATEGORY_FIELDS,
  BID_ITEM_ZOHO_FIELDS,
  type BidItemFacts,
  EMPTY_BID_ITEM_DETAILS,
  bidDetailsForEvent,
  bidItemArtist,
  bidItemDetailLines,
  bidLotCategorySlug,
  bidLotPrefill,
  laxConsignorText,
  laxEstimateText,
  ownCategoryFields,
  restrictedMaterialBlocks,
  restrictedMaterialClearanceRefusal,
} from "./bid-item.js";
import { type ProductLaxState, holdBlocksApply, productHolds } from "./catalogue-holds.js";
import { EMPTY_CODE_REGISTRY, planRegistryBackfill } from "./code-registry.js";
import { BID_ITEM_TYPES } from "./item-type.js";
import { formatDealName } from "./naming.js";
import { checkOfferable } from "./offer-lock.js";
import { isOneOffKind } from "./stock-code.js";
import { zohoFieldOwner, zohoFieldRule } from "./zoho-field-ownership.js";

const watch = (over: Partial<BidItemFacts> = {}): BidItemFacts => ({
  itemType: "watch",
  maker: "Rolex",
  proposedConsignor: null,
  restrictedMaterial: "None",
  restrictedMaterialCleared: null,
  details: {
    materials: "Steel",
    conditionSummary: "Light wear to the bracelet.",
    provenance: "Bought new in 1998; one owner.",
    fields: {
      Watch_Model: "Submariner",
      Watch_Reference: "16610",
      Serial_Number: "T123456",
      Movement: "Automatic",
      Case_Material: "Steel",
      Case_Diameter_mm: 40,
      Bracelet_Strap: "Oyster",
      Box_And_Papers: "Box and papers",
      Service_History: "Serviced 2024",
    },
  },
  ...over,
});

describe("Bid item fields (design section 5)", () => {
  it("are Zoho-owned fields of the item's own category in the ownership table", () => {
    for (const type of BID_ITEM_TYPES) {
      for (const field of BID_CATEGORY_FIELDS[type]) {
        expect(zohoFieldOwner("Products", field.api)).toBe("zoho");
        expect(zohoFieldRule("Products", field.api)?.itemTypes).toContain(type);
      }
    }
    for (const field of BID_ITEM_ZOHO_FIELDS)
      expect(zohoFieldRule("Products", field)).not.toBeNull();
  });

  it("never copy the serial number into a lot", () => {
    const lines = bidItemDetailLines(watch());
    expect(lines.join("\n")).not.toContain("T123456");
    expect(lines).toEqual([
      "Model: Submariner",
      "Reference: 16610",
      "Movement: Automatic",
      "Case: Steel",
      "Case diameter: 40 mm",
      "Box and papers: Box and papers",
    ]);
  });
});

describe("bidLotPrefill", () => {
  it("fills a watch's draft lot: maker, materials, category facts, provenance, category", () => {
    const prefill = bidLotPrefill({
      title: "Rolex Submariner 16610",
      dimensions: "40 mm",
      year: 1998,
      bidItem: watch(),
    });
    expect(prefill).toEqual({
      title: "Rolex Submariner 16610",
      makerName: "Rolex",
      medium: "Steel",
      dimensions: "40 mm",
      year: 1998,
      description:
        "Model: Submariner\nReference: 16610\nMovement: Automatic\nCase: Steel\nCase diameter: 40 mm\nBox and papers: Box and papers",
      provenance: "Bought new in 1998; one owner.",
      categorySlug: "watches-clocks",
    });
  });

  it("maps categories through LAX's own map, by sub-type for objects", () => {
    const details = (fields: Record<string, string>) => ({ ...EMPTY_BID_ITEM_DETAILS, fields });
    expect(bidLotCategorySlug("jewellery", details({ Jewellery_Type: "Ring" }))).toBe("jewellery");
    expect(bidLotCategorySlug("object", details({ Object_Type: "Sculpture" }))).toBe("sculpture");
    expect(bidLotCategorySlug("object", details({ Object_Type: "Ceramics" }))).toBe(
      "design-decorative-arts",
    );
    // A picklist label reworded in Zoho falls back to the category's default, never breaks.
    expect(bidLotCategorySlug("object", details({ Object_Type: "Pottery" }))).toBe(
      "design-decorative-arts",
    );
  });

  it("names a Bid item with no maker plainly, and its register artist is the category", () => {
    expect(
      bidLotPrefill({
        title: "Vase",
        dimensions: null,
        year: null,
        bidItem: watch({ maker: null }),
      }).makerName,
    ).toBe("Maker unknown");
    expect(bidItemArtist("jewellery", " Cartier ")).toEqual({
      zohoArtistId: null,
      name: "Cartier",
      code: "JWL",
    });
  });
});

describe("restricted material (question 9.7)", () => {
  it("blocks until an Administrator clears that exact value", () => {
    expect(
      restrictedMaterialBlocks({ restrictedMaterial: "None", restrictedMaterialCleared: null }),
    ).toBe(false);
    expect(
      restrictedMaterialBlocks({ restrictedMaterial: "Ivory", restrictedMaterialCleared: null }),
    ).toBe(true);
    expect(
      restrictedMaterialBlocks({ restrictedMaterial: "Ivory", restrictedMaterialCleared: "Ivory" }),
    ).toBe(false);
    // A change after clearance holds it again.
    expect(
      restrictedMaterialBlocks({
        restrictedMaterial: "Tortoiseshell",
        restrictedMaterialCleared: "Ivory",
      }),
    ).toBe(true);
    expect(
      restrictedMaterialBlocks({ restrictedMaterial: null, restrictedMaterialCleared: null }),
    ).toBe(true);
  });

  it("refuses a clearance with nothing to clear, for a value Zoho no longer shows, or twice", () => {
    const item = { restrictedMaterial: "Ivory", restrictedMaterialCleared: null };
    expect(restrictedMaterialClearanceRefusal(item, "Ivory")).toBeNull();
    expect(restrictedMaterialClearanceRefusal(item, "Unknown")).toBe("value_changed");
    expect(
      restrictedMaterialClearanceRefusal({ ...item, restrictedMaterialCleared: "Ivory" }, "Ivory"),
    ).toBe("already_cleared");
    expect(
      restrictedMaterialClearanceRefusal({ ...item, restrictedMaterial: "None" }, "None"),
    ).toBe("nothing_to_clear");
    expect(restrictedMaterialClearanceRefusal(null, "Ivory")).toBe("not_a_bid_item");
  });

  it("is a hold that waits for the clearance and does not stop the item being registered", () => {
    const state: ProductLaxState = {
      applied: null,
      laxIssuesStockCodes: true,
      artistCode: null,
      registry: EMPTY_CODE_REGISTRY,
      lotCreated: false,
      restrictedMaterialCleared: null,
    };
    const holds = productHolds(
      {
        itemType: "Watch",
        artistZohoId: null,
        collectionCode: null,
        makerCode: null,
        referenceStockCode: null,
        restrictedMaterial: "Ivory",
      },
      state,
    );
    expect(holds).toHaveLength(1);
    expect(holds[0]).toMatchObject({
      field: "Restricted_Material",
      reason: "restricted_material",
      waitsFor: "restricted_material_cleared",
    });
    expect(holds.filter(holdBlocksApply)).toEqual([]);
  });

  it("blocks Offer at auction for a Bid item and never for an original", () => {
    const base = {
      kind: "object" as const,
      offer: { state: "held" as const, ref: null },
      catalogueStatus: "Available",
    };
    expect(auctionOfferBlockers({ ...base, bidItem: watch() }, null)).toEqual([]);
    expect(
      auctionOfferBlockers({ ...base, bidItem: watch({ restrictedMaterial: "Ivory" }) }, null).map(
        (b) => b.reason,
      ),
    ).toEqual(["restricted_material"]);
    expect(
      auctionOfferBlockers({ ...base, kind: "print", bidItem: null }, null).map((b) => b.reason),
    ).toEqual(["print"]);
    // Review finding 4: an object with no Bid item facts is blocked, not waved through.
    expect(auctionOfferBlockers({ ...base, bidItem: null }, null).map((b) => b.reason)).toEqual([
      "restricted_material",
    ]);
    expect(
      auctionOfferBlockers({ ...base, kind: "original", bidItem: null }, null).map((b) => b.reason),
    ).toEqual([]);
  });
});

describe("Item_Type between Artwork and a Bid item", () => {
  it("is held once LAX has issued the stock code, before any lot", () => {
    const holds = productHolds(
      {
        itemType: "Artwork",
        artistZohoId: "A1",
        collectionCode: null,
        makerCode: null,
        referenceStockCode: "LAX-OBJ-WAT-GEN-26-0001",
        restrictedMaterial: null,
      },
      {
        applied: {
          itemType: "watch",
          artistZohoId: null,
          collectionCode: null,
          stockCode: "LAX-OBJ-WAT-GEN-26-0001",
        },
        laxIssuesStockCodes: true,
        artistCode: null,
        registry: EMPTY_CODE_REGISTRY,
        lotCreated: false,
        restrictedMaterialCleared: null,
      },
    );
    expect(holds.map((h) => h.reason)).toContain("item_type_locked");
  });
});

describe("one-off items", () => {
  it("are originals and Bid items, governed by the offer lock alike", () => {
    expect(isOneOffKind("object")).toBe(true);
    expect(isOneOffKind("original")).toBe(true);
    expect(isOneOffKind("print")).toBe(false);
    const entry = {
      id: "00000000-0000-4000-8000-000000000001",
      zohoProductId: "5001",
      stockCode: "LAX-OBJ-WAT-GEN-26-0001",
      kind: "object" as const,
      sourceOriginalId: null,
      title: "Rolex Submariner",
      artist: bidItemArtist("watch", "Rolex"),
      medium: null,
      dimensions: null,
      year: null,
      imageRefs: [],
      catalogueStatus: "Available",
      offer: { state: "private_sale" as const, ref: { kind: "private_sale" as const, id: "d1" } },
      zohoModifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    };
    expect(checkOfferable(entry, { kind: "bid_lot", id: "lot-1" }).ok).toBe(false);
  });
});

describe("LAX-owned fields written to Zoho", () => {
  it("LAX_Consignor names the client with their LAX client reference", () => {
    expect(laxConsignorText({ kind: "client", partyId: "6b0f…", name: "  Jane   Smith " })).toBe(
      "Jane Smith (LAX client 6b0f…)",
    );
    expect(laxConsignorText({ kind: "lax" })).toBe("LAX owns this item");
    expect(laxConsignorText(null)).toBeNull();
  });

  it("LAX_Estimate shows the open lot's estimate and its sale day, never more", () => {
    expect(
      laxEstimateText({
        estimate: { low: "2000.00", high: "3000", currency: "GBP" },
        saleStartsAt: new Date("2026-12-14T18:00:00Z"),
      }),
    ).toBe("£2,000 – £3,000 (sale 14 Dec)");
    expect(laxEstimateText({ estimate: { low: "500", high: "500" }, saleStartsAt: null })).toBe(
      "£500",
    );
    expect(laxEstimateText({ estimate: null, saleStartsAt: new Date() })).toBeNull();
    expect(laxEstimateText({ estimate: { low: "abc", high: "1" }, saleStartsAt: null })).toBeNull();
  });

  it("writes the sale day in London time and the house month spelling, through @auction/datetime", () => {
    // 23:30 UTC on 14 Sep is already 15 Sep in London (BST); the house spelling is "Sep", not "Sept".
    expect(
      laxEstimateText({
        estimate: { low: "1000", high: "1500" },
        saleStartsAt: new Date("2026-09-14T23:30:00Z"),
      }),
    ).toBe("£1,000 – £1,500 (sale 15 Sep)");
    // In winter London is on UTC: 23:30 UTC on 14 Dec stays 14 Dec.
    expect(
      laxEstimateText({
        estimate: { low: "1000", high: "1500" },
        saleStartsAt: new Date("2026-12-14T23:30:00Z"),
      }),
    ).toBe("£1,000 – £1,500 (sale 14 Dec)");
  });

  it("names a consignment deal with the category in the artist place and Auction Consignment", () => {
    expect(
      formatDealName({
        client: "Smith",
        stockCode: "LAX-OBJ-WAT-GEN-26-0001",
        dealType: "Auction Consignment",
        at: new Date("2026-11-24T10:00:00Z"),
      }),
    ).toBe("Smith — WAT — LAX-OBJ-WAT-GEN-26-0001 — Auction Consignment — 2026-11");
  });
});

describe("the code registry backfill", () => {
  it("never reads a Bid item code as an artist and collection", () => {
    const plan = planRegistryBackfill(
      [
        { stockCode: "LAX-OBJ-WAT-GEN-26-0001", artistZohoId: null, artistName: "Rolex" },
        { stockCode: "LAX-ORI-MP-GAC-26-0001", artistZohoId: "A1", artistName: "M P" },
      ],
      EMPTY_CODE_REGISTRY,
    );
    expect(plan.add.artists.map((a) => a.code)).toEqual(["MP"]);
    expect(plan.add.makers).toEqual([]);
    expect(plan.problems).toEqual([]);
  });
});

describe("Bid item facts kept and published (PR 5 review nits 13 and 14)", () => {
  it("keeps only the item's own category fields", () => {
    const mixed = { Watch_Model: "Submariner", Jewellery_Type: "Brooch", Metal: "Gold" };
    expect(ownCategoryFields("watch", mixed)).toEqual({ Watch_Model: "Submariner" });
    expect(ownCategoryFields("jewellery", mixed)).toEqual({
      Jewellery_Type: "Brooch",
      Metal: "Gold",
    });
    expect(ownCategoryFields(null, mixed)).toEqual({});
  });

  it("leaves the serial number out of a domain event and withholds the provenance text", () => {
    const details = watch({ details: { ...watch().details } }).details;
    const published = bidDetailsForEvent(details);
    expect(published?.fields).not.toHaveProperty("Serial_Number");
    expect(published?.fields.Watch_Model).toBe("Submariner");
    expect(published?.provenance).toBe("withheld");
    expect(JSON.stringify(published)).not.toContain("T123456");
    expect(JSON.stringify(published)).not.toContain("one owner");
    expect(bidDetailsForEvent({ ...details, provenance: null })?.provenance).toBeNull();
    expect(bidDetailsForEvent(null)).toBeNull();
  });
});
