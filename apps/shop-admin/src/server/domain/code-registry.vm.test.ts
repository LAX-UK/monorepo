import { describe, expect, it } from "vitest";
import {
  CODE_HINT,
  CODE_REGISTRY_KINDS,
  codeRegistryRows,
  searchCodeRegistryRows,
} from "./code-registry.vm";

describe("code registry hints", () => {
  it("tell staff, for every registry, that a code cannot be changed once added", () => {
    for (const kind of CODE_REGISTRY_KINDS) {
      expect(CODE_HINT[kind]).toMatch(/It cannot be changed later\.$/);
    }
  });
});

describe("searchCodeRegistryRows", () => {
  const rows = codeRegistryRows(
    {
      artists: [],
      collections: [
        {
          artistCode: "MP",
          artistName: "Mia Park",
          code: "GAC",
          name: "Garden at Chelsea",
          addedAt: "2026-11-20T09:00:00.000Z",
        },
        {
          artistCode: "NA",
          artistName: "Noor Ali",
          code: "SEA",
          name: "Seascapes",
          addedAt: "2026-11-20T09:00:00.000Z",
        },
      ],
      makers: [],
      uncodedArtists: [],
    },
    "collections",
  );

  it("keeps rows whose code, name or artist contains the search, ignoring case", () => {
    expect(searchCodeRegistryRows(rows, " gac ").map((r) => r.code)).toEqual(["GAC"]);
    expect(searchCodeRegistryRows(rows, "noor").map((r) => r.code)).toEqual(["SEA"]);
    expect(searchCodeRegistryRows(rows, "mp").map((r) => r.code)).toEqual(["GAC"]);
    expect(searchCodeRegistryRows(rows, "")).toHaveLength(2);
    expect(searchCodeRegistryRows(rows, "zzz")).toEqual([]);
  });
});
