import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { pageCover } from "@auction/db/schema";
import type { PageCoverPick } from "@auction/types";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzlePageCoverRepository } from "./drizzle-page-cover.repository.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;

const pick: PageCoverPick = {
  pageKey: "private_sales",
  imageKey: "uploads/private-sales.jpg",
  width: 2400,
  height: 1200,
  focal: { x: 0.5, y: 0.4 },
  phoneCrop: null,
  look: "object",
  creditLotId: null,
  alt: "A framed drawing on a table",
};

/**
 * The Bid API writes page covers connected as `api_app`. This runs the repository as that role
 * against a database with `db:roles` applied, so a missing grant on `page_cover`, or on the lot
 * and sale tables the credit-lot lookup reads, fails here rather than in front of staff. The row
 * is removed as the owner afterwards.
 */
describe.skipIf(!OWNER_URL || !API_URL)("page covers as api_app (integration)", () => {
  it("lists, replaces, looks up a credit lot and removes a picture", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by the skip above
    const owner = createDb(OWNER_URL!);
    // biome-ignore lint/style/noNonNullAssertion: gated by the skip above
    const api = createDb(API_URL!);
    const covers = new DrizzlePageCoverRepository(api);
    const userId = `page-cover-api-${randomUUID().slice(0, 8)}`;

    try {
      const stored = await covers.upsert(pick, userId);
      expect(stored).toMatchObject({ ...pick, updatedBy: userId });

      const listed = (await covers.findAll()).filter((row) => row.pageKey === "private_sales");
      expect(listed).toHaveLength(1);

      await covers.upsert({ ...pick, alt: "A drawing" }, userId);
      const replaced = (await covers.findAll()).filter((row) => row.pageKey === "private_sales");
      expect(replaced[0]?.alt).toBe("A drawing");

      expect(await covers.findCreditLot(randomUUID())).toBeNull();

      let audited = 0;
      expect(
        await covers.remove("private_sales", async () => {
          audited += 1;
        }),
      ).toBe(true);
      expect(audited).toBe(1);
      expect(await covers.remove("private_sales")).toBe(false);
    } finally {
      await owner.delete(pageCover).where(eq(pageCover.pageKey, "private_sales"));
    }
  });
});
