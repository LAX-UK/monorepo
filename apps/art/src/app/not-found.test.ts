import { describe, expect, it } from "vitest";
import { metadata } from "./not-found";

describe("art not-found", () => {
  it("titles the tab and keeps the page out of search", () => {
    expect(metadata.title).toBe("Page not found | lax.art");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
