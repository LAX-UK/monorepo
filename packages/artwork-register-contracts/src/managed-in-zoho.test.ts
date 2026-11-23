import { describe, expect, it } from "vitest";
import {
  MANAGED_IN_ZOHO,
  MANAGED_IN_ZOHO_STATUS,
  laxEditableFields,
  managedInZohoRefusal,
} from "./managed-in-zoho.js";

describe("managed_in_zoho", () => {
  it("refuses a Zoho-owned field on a Zoho-linked record with 409 managed_in_zoho", () => {
    expect(
      managedInZohoRefusal("shop_artwork_prints", ["description", "runSize", "printSize"], {
        zohoLinked: true,
      }),
    ).toEqual({
      code: "managed_in_zoho",
      status: 409,
      message: "This comes from Zoho. Change it in Zoho. It arrives here by itself.",
      record: "shop_artwork_prints",
      fields: ["runSize", "printSize"],
    });
    expect(MANAGED_IN_ZOHO).toBe("managed_in_zoho");
    expect(MANAGED_IN_ZOHO_STATUS).toBe(409);
  });

  it("allows LAX-owned fields on a Zoho-linked record", () => {
    expect(
      managedInZohoRefusal("shop_artwork_prints", ["description", "printPriceFloorPence"], {
        zohoLinked: true,
      }),
    ).toBeNull();
    expect(managedInZohoRefusal("lot", ["estimate", "reserve"], { zohoLinked: true })).toBeNull();
  });

  it("allows every field on a record that is not linked to Zoho", () => {
    expect(managedInZohoRefusal("lot", ["title", "maker"], { zohoLinked: false })).toBeNull();
  });

  it("never refuses an edition field: editions are LAX's", () => {
    expect(
      managedInZohoRefusal("shop_edition", ["editionNumber", "allocation"], { zohoLinked: true }),
    ).toBeNull();
  });

  it("lists what staff may still edit in LAX", () => {
    expect(laxEditableFields("shop_artwork_original")).toEqual([
      "price",
      "description",
      "seo",
      "publish",
    ]);
  });
});
