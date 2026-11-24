import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GALLERY_ORDER_SUBJECT_PREFIX } from "./crm-event-mappers.js";

/**
 * The worker does not depend on shop-domain, so it keeps its own copy of the gallery order owner's
 * prefix. This pins the copy to shop-domain's `GALLERY_SUBJECT_PREFIX` (the one shop-api gives a
 * gallery order), so a change there fails here instead of silently making Zoho deals for walk-ins.
 */
describe("gallery order owner prefix (review finding 11)", () => {
  it("is shop-domain's GALLERY_SUBJECT_PREFIX", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(
      join(here, "../../../../../packages/shop-domain/src/gallery-sale.ts"),
      "utf8",
    );
    const match = source.match(/export const GALLERY_SUBJECT_PREFIX = "([^"]+)";/);
    expect(match?.[1]).toBeDefined();
    expect(GALLERY_ORDER_SUBJECT_PREFIX).toBe(match?.[1]);
  });
});
