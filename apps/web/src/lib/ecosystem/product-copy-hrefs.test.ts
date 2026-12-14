import { beforeEach, describe, expect, it, vi } from "vitest";

const loadBidFamilyLinks = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ecosystem/product-directory.server", () => ({ loadBidFamilyLinks }));

const { bidProductCopyHrefs } = await import("./product-copy-hrefs");

describe("bidProductCopyHrefs", () => {
  beforeEach(() => loadBidFamilyLinks.mockReset());

  it("maps each family link to its product and leaves a missing product out", () => {
    loadBidFamilyLinks.mockReturnValue([
      { id: "art", label: "lax art", href: "https://lax.art", current: false },
      { id: "bid", label: "lax bid", href: "/", current: true },
      { id: "account", label: "lax account", href: "https://account.lax.bid", current: false },
    ]);
    const hrefs = bidProductCopyHrefs();
    expect(hrefs.art).toBe("https://lax.art");
    expect(hrefs.account).toBe("https://account.lax.bid");
    expect(hrefs.shop).toBeUndefined();
  });

  it("is empty when no product has an address in this environment", () => {
    loadBidFamilyLinks.mockReturnValue([]);
    expect(bidProductCopyHrefs()).toEqual({});
  });
});
