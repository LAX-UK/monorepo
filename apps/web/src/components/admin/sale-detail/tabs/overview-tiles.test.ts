import { describe, expect, it } from "vitest";
import { tilesFor } from "./overview-tab";

describe("the Overview numbers", () => {
  it("shows a draft's lots, estimate, registrations and revenue, and a live sale's hammer and bidders", () => {
    expect(tilesFor("draft", false)).toEqual(["lots", "estimate", "registrations", "revenue"]);
    expect(tilesFor("active", false)).toEqual(["lots", "hammer", "revenue", "bidders"]);
  });

  it("leaves out registrations, bids and revenue for a sale on ATG, where LAX holds none of them", () => {
    expect(tilesFor("draft", true)).toEqual(["lots", "estimate"]);
  });
});
