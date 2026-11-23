import { LAX_PRODUCT_NAMES, LEGAL_ENTITIES } from "@auction/branding";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("Bid web app manifest", () => {
  const result = manifest();

  it("installs as the product, LAX Bid", () => {
    expect(result.name).toBe(LAX_PRODUCT_NAMES.bid);
    expect(result.short_name).toBe(LAX_PRODUCT_NAMES.bid);
  });

  it("never names a company", () => {
    const text = JSON.stringify(result);
    for (const entity of Object.values(LEGAL_ENTITIES)) {
      expect(text).not.toContain(entity.name);
    }
    expect(text).not.toContain("London Auction House");
  });
});
