import type { CodeRegistry } from "@auction/artwork-register-contracts";
import { describe, expect, it } from "vitest";
import { type OriginalContext, assessOriginal } from "./assess-original.js";
import { ARTIST_ZOHO_ID, T0, original, registerEntry } from "./catalogue-fixtures.js";

const registry: CodeRegistry = {
  artists: [{ code: "QZ", zohoArtistId: ARTIST_ZOHO_ID, name: "Test Painter" }],
  collections: [
    { artistCode: "QZ", code: "GAC", name: "Gallery collection" },
    { artistCode: "QZ", code: "SEA", name: "Sea pictures" },
  ],
  makers: [],
};

function ctx(overrides: Partial<OriginalContext> = {}): OriginalContext {
  return {
    existing: null,
    holderOfStockCode: null,
    registry,
    highestIssued: () => 7,
    now: T0,
    ...overrides,
  };
}

describe("assessOriginal (catalogue conventions, dry run)", () => {
  it("reports the stock code LAX would issue for a blank Reference_Stock_Code, not missing_stock_code", () => {
    const result = assessOriginal(original(), ctx());
    expect(result).toMatchObject({
      module: "Products",
      outcome: "create",
      reason: "would_issue_stock_code",
      code: "LAX-ORI-QZ-GAC-26-0008",
      holds: [],
    });
    expect(result.detail.wouldIssue).toEqual({ stockCode: "LAX-ORI-QZ-GAC-26-0008" });
  });

  it("starts a new series at 0001 and reads Collection_Code for the collection segment", () => {
    const result = assessOriginal(
      original({ collectionCode: "SEA" }),
      ctx({ highestIssued: () => null }),
    );
    expect(result.code).toBe("LAX-ORI-QZ-SEA-26-0001");
  });

  it("holds a stock code typed on a new Product: LAX issues it", () => {
    const result = assessOriginal(original({ stockCode: "LAX-ORI-QZ-GAC-26-0042" }), ctx());
    expect(result.outcome).toBe("hold");
    expect(result.holds[0]).toMatchObject({
      field: "Reference_Stock_Code",
      reason: "stock_code_typed",
      waitsFor: "zoho_edit",
    });
  });

  it("holds a new original without a collection, or with one not in the registry", () => {
    expect(assessOriginal(original({ collectionCode: null }), ctx()).reason).toBe(
      "collection_code_missing",
    );
    const unknown = assessOriginal(original({ collectionCode: "ZZZ" }), ctx());
    expect(unknown.holds[0]).toMatchObject({ field: "Collection_Code", reason: "unknown_code" });
  });

  it("holds an artist the artist registry does not know yet", () => {
    const result = assessOriginal(
      original({
        artist: { id: "4400000000000000999", name: "New Painter", code1: "NP", code2: null },
      }),
      ctx(),
    );
    expect(result.outcome).toBe("hold");
    expect(result.detail.artistCode).toBeNull();
  });

  it("skips test artists and Products without a title, whatever the code", () => {
    expect(
      assessOriginal(
        original({ artist: { id: "1", name: "DEMO - Someone", code1: "DM", code2: null } }),
        ctx(),
      ).reason,
    ).toBe("demo_artist");
    expect(assessOriginal(original({ title: null }), ctx()).reason).toBe("missing_title");
  });

  it("compares an original already in the register as the artwork sync does", () => {
    const existing = registerEntry({
      zohoProductId: "4500000000000000111",
      title: "Evening Field",
    });
    const later = new Date(T0.getTime() + 60_000);
    const changed = original({ stockCode: existing.stockCode, modifiedAt: later });
    const result = assessOriginal(changed, ctx({ existing }));
    expect(result.outcome).toBe("update");
    expect(result.code).toBe(existing.stockCode);
    expect(Object.keys(result.detail.changes as object)).toEqual(
      expect.arrayContaining(["dimensions", "zohoPrice"]),
    );
    const unchanged = original({
      stockCode: existing.stockCode,
      modifiedAt: later,
      dimensions: existing.dimensions,
      unitPrice: 1200,
    });
    expect(assessOriginal(unchanged, ctx({ existing })).outcome).toBe("unchanged");
    // A change Zoho already sent (same modified time) is stale, as in the artwork sync.
    expect(
      assessOriginal(original({ stockCode: existing.stockCode }), ctx({ existing })).outcome,
    ).toBe("stale");
  });

  it("holds a collection change once the stock code is issued", () => {
    const existing = registerEntry({ zohoProductId: "4500000000000000111" });
    const result = assessOriginal(
      original({ stockCode: existing.stockCode, collectionCode: "SEA" }),
      ctx({ existing }),
    );
    expect(result.outcome).toBe("hold");
    expect(result.holds[0]).toMatchObject({
      field: "Collection_Code",
      reason: "stock_code_part_locked",
    });
  });
  it("holds a stock code changed in Zoho on an original already issued, never 'would update'", () => {
    const existing = registerEntry({ zohoProductId: "4500000000000000111" });
    const later = new Date(T0.getTime() + 60_000);
    const result = assessOriginal(
      original({ stockCode: "LAX-ORI-MP-GAC-26-0099", modifiedAt: later }),
      ctx({ existing }),
    );
    expect(result.outcome).toBe("hold");
    expect(result.reason).toBe("identity_code_conflict");
    expect(result.code).toBe(existing.stockCode);
    expect(result.holds[0]).toMatchObject({
      field: "Reference_Stock_Code",
      reason: "identity_code_conflict",
      laxValue: existing.stockCode,
    });
    expect(result.detail.laxSyncIssue).toContain(existing.stockCode);
  });
});
