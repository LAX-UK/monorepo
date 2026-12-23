import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import { describe, expect, it } from "vitest";
import { ALERT_LINK_COPY } from "./alert-link-copy.js";

describe("alert link copy", () => {
  it("names Bid the way the product names table does", () => {
    const { bid } = ALERT_LINK_COPY;
    const name = LAX_PRODUCT_NAMES.bid;
    expect(bid.brandName).toBe(name);
    expect(bid.confirm.readyDescription("a***@example.com")).toContain(`when ${name} announces`);
    expect(bid.stop.readyTitle).toBe(`Stop ${name} alert emails?`);
    expect(bid.stop.allButton).toBe(`Stop all ${name} alerts`);
    expect(bid.links.home.label).toBe(`Back to ${name}`);
  });

  it("never writes a product in capitals", () => {
    expect(JSON.stringify(ALERT_LINK_COPY)).not.toMatch(/LAX (Bid|Shop|Art|Account)/);
  });
});
