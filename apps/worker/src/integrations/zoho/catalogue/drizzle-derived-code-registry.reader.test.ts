import type { CodeRegistry, RegistryBackfillRow } from "@auction/artwork-register-contracts";
import { describe, expect, it } from "vitest";
import {
  createStoredOrDerivedCodeRegistryReader,
  storedWithDerived,
} from "./drizzle-derived-code-registry.reader.js";

const STORED: CodeRegistry = {
  artists: [{ code: "MP", zohoArtistId: "4100000000000000001", name: "Mara Pell" }],
  collections: [{ artistCode: "MP", code: "GAC", name: "GAC" }],
  makers: [],
};

const rows: RegistryBackfillRow[] = [
  { stockCode: "LAX-ORI-MP-GAC-26-0001", artistZohoId: "4100000000000000001", artistName: "x" },
  // A new artist taken in from a typed code during the canary, after the backfill ran.
  { stockCode: "LAX-ORI-QR-SEA-26-0001", artistZohoId: "4100000000000000002", artistName: "Q R" },
];

describe("the code registry the catalogue sync reads (stored and derived together)", () => {
  it("keeps every stored entry and adds what the register holds that the backfill would add", () => {
    const merged = storedWithDerived(STORED, rows);
    expect(merged.artists.map((a) => a.code)).toEqual(["MP", "QR"]);
    expect(merged.collections.map((c) => `${c.artistCode}-${c.code}`)).toEqual([
      "MP-GAC",
      "QR-SEA",
    ]);
  });

  it("never adds a derived entry that clashes with a stored one", () => {
    const clash: RegistryBackfillRow[] = [
      // Another Zoho artist under the stored artist's code.
      { stockCode: "LAX-ORI-MP-NEW-26-0001", artistZohoId: "4100000000000000009", artistName: "y" },
    ];
    const merged = storedWithDerived(STORED, clash);
    expect(merged.artists).toEqual(STORED.artists);
  });

  it("reads the stored registry with the derived additions once anything is stored, else derives", async () => {
    let entries = false;
    const reader = createStoredOrDerivedCodeRegistryReader(
      { hasEntries: async () => entries, read: async () => STORED },
      { rows: async () => rows },
    );
    const before = await reader.read();
    expect(before.artists.map((a) => a.code)).toEqual(["MP", "QR"]);
    entries = true;
    const after = await reader.read();
    // The new artist still reaches the registry the sync checks against.
    expect(after.artists.map((a) => a.code)).toEqual(["MP", "QR"]);
  });
});
