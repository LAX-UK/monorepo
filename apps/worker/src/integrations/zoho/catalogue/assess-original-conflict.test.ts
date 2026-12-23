import type { CodeRegistry } from "@auction/artwork-register-contracts";
import { describe, expect, it, vi } from "vitest";
import { assessOriginal } from "./assess-original.js";
import { ARTIST_ZOHO_ID, T0, original, registerEntry } from "./catalogue-fixtures.js";

// The field holds catch every LAX-owned change Zoho can make today. Turned off here, so the
// ownership check's fallback is reached as it would be for a field the holds do not cover yet.
vi.mock("@auction/artwork-register-contracts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@auction/artwork-register-contracts")>()),
  productHolds: () => [],
}));

const registry: CodeRegistry = {
  artists: [{ code: "QZ", zohoArtistId: ARTIST_ZOHO_ID, name: "Test Painter" }],
  collections: [{ artistCode: "QZ", code: "GAC", name: "Gallery collection" }],
  makers: [],
};

describe("assessOriginal, a LAX-owned change the field holds miss", () => {
  it("is held with a hold per field and a LAX_Sync_Issue line, never 'would update'", () => {
    const existing = registerEntry({ zohoProductId: "4500000000000000111" });
    const result = assessOriginal(
      original({
        stockCode: "LAX-ORI-QZ-GAC-26-0099",
        modifiedAt: new Date(T0.getTime() + 60_000),
      }),
      {
        existing,
        holderOfStockCode: null,
        registry,
        highestIssued: () => 7,
        now: T0,
      },
    );
    expect(result.outcome).toBe("hold");
    expect(result.reason).toBe("identity_code_conflict");
    expect(result.holds).toEqual([
      {
        field: "Reference_Stock_Code",
        reason: "identity_code_conflict",
        zohoValue: "LAX-ORI-QZ-GAC-26-0099",
        laxValue: existing.stockCode,
        waitsFor: "zoho_edit",
        message: `Reference_Stock_Code is kept by LAX and cannot change in Zoho. LAX keeps ${existing.stockCode}. Change it back.`,
      },
    ]);
    expect(result.detail.laxSyncIssue).toBe(result.holds[0]?.message);
  });
});
