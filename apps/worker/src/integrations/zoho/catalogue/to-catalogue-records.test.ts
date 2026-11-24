import { describe, expect, it } from "vitest";
import { toCatalogueBidFields } from "./to-catalogue-records.js";

describe("toCatalogueBidFields (PR 5 review nit 14)", () => {
  it("keeps only the category fields of the item's own Item_Type", () => {
    // A jewel first entered as a watch: the watch fields are still on the shared layout.
    const row = {
      Item_Type: "Jewellery",
      Watch_Model: "Submariner",
      Serial_Number: "T123456",
      Jewellery_Type: "Brooch",
      Metal: "Yellow gold",
    };
    expect(toCatalogueBidFields(row).fields).toEqual({
      Jewellery_Type: "Brooch",
      Metal: "Yellow gold",
    });
  });

  it("keeps no category fields while Item_Type is not one LAX knows (the record is held)", () => {
    expect(toCatalogueBidFields({ Item_Type: "Handbag", Watch_Model: "X" }).fields).toEqual({});
  });
});
