import {
  collectionExportHref,
  collectionExportUnavailableHref,
  searchFromPageParams,
} from "@/lib/seller/collection-export-links";
import { describe, expect, it } from "vitest";

describe("collection export links", () => {
  it("keeps the search and period on the file and on its error page", () => {
    const search = new URLSearchParams({ scope: "view", q: "Hepworth", from: "2026-01-01" });
    expect(collectionExportHref(search)).toBe(
      "/collection/export?scope=view&q=Hepworth&from=2026-01-01",
    );
    expect(collectionExportUnavailableHref(search)).toBe(
      "/collection/export/unavailable?scope=view&q=Hepworth&from=2026-01-01",
    );
  });

  it("drops the question mark when there is no query", () => {
    expect(collectionExportHref()).toBe("/collection/export");
    expect(collectionExportUnavailableHref("?")).toBe("/collection/export/unavailable");
  });

  it("reads a page's searchParams back as the same query", () => {
    expect(
      searchFromPageParams({ scope: "all", tag: ["a", "b"], skipped: undefined }).toString(),
    ).toBe("scope=all&tag=a&tag=b");
  });
});
