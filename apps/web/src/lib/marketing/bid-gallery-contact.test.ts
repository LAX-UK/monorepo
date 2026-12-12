import { describe, expect, it } from "vitest";
import { bidGalleryDetails } from "./bid-gallery-contact";

describe("bidGalleryDetails", () => {
  it("lists phone, email, address and hours in the shared order", () => {
    expect(bidGalleryDetails().map((detail) => detail.kind)).toEqual([
      "phone",
      "email",
      "address",
      "hours",
    ]);
  });

  it("links the phone and email, and the address to a map", () => {
    const [phone, email, address] = bidGalleryDetails();
    expect(phone?.href).toBe("tel:08002084800");
    expect(email?.href).toBe("mailto:info@lax.bid");
    expect(address?.href).toContain("https://www.google.com/maps/search/");
    expect(address?.text).toContain("156 New Cavendish Street");
  });
});
