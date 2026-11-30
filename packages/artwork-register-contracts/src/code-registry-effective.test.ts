import { describe, expect, it } from "vitest";
import {
  EMPTY_CODE_REGISTRY,
  checkNewArtistCode,
  effectiveCodeRegistry,
  issuedRegistryCodes,
} from "./code-registry.js";

const rows = [
  { stockCode: "LAX-ORI-QZX-GAC-26-0001", artistZohoId: "za-x", artistName: "Artist X" },
  { stockCode: "LAX-ORI-NOZ-AB-26-0001", artistZohoId: null, artistName: "No Zoho" },
  { stockCode: "LAX-ORI-LEGACY-AB-26-0001", artistZohoId: "za-l", artistName: "Legacy" },
];

describe("effectiveCodeRegistry", () => {
  it("is the stored registry plus what the register's stock codes add", () => {
    const stored = {
      ...EMPTY_CODE_REGISTRY,
      artists: [{ code: "MP", zohoArtistId: "za-m", name: "Mia" }],
    };
    const registry = effectiveCodeRegistry(stored, rows);
    expect(registry.artists.map((a) => a.code)).toEqual(["MP", "QZX"]);
    expect(registry.collections).toContainEqual({ artistCode: "QZX", code: "GAC", name: "GAC" });
  });

  it("refuses a new artist the code already printed on another artist's stock codes", () => {
    const registry = effectiveCodeRegistry(EMPTY_CODE_REGISTRY, rows);
    expect(
      checkNewArtistCode(registry, { code: "QZX", zohoArtistId: "za-y", name: "Artist Y" })?.reason,
    ).toBe("code_taken");
    expect(
      checkNewArtistCode(registry, { code: "QQ", zohoArtistId: "za-x", name: "Artist X" })?.reason,
    ).toBe("artist_already_coded");
  });
});

describe("issuedRegistryCodes", () => {
  it("lists every artist code and pair on a stock code, even ones the backfill leaves out", () => {
    const issued = issuedRegistryCodes([
      ...rows,
      { stockCode: "not a code", artistZohoId: "za-z", artistName: "Z" },
    ]);
    expect([...issued.artists].sort()).toEqual(["LEGACY", "NOZ", "QZX"]);
    expect(issued.collections.has("NOZ-AB")).toBe(true);
  });
});
