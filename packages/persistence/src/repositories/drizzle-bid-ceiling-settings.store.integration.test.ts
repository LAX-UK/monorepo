import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  BID_CEILING_DEFAULT_SETTING_KEY,
  absenteeBid,
  bid,
  bidBiddingSetting,
  legalEntity,
  lot,
  sale,
  user,
} from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BidCeilingChange } from "../interfaces/bid-ceiling-settings.store.js";
import { DrizzleBidCeilingSettingsStore } from "./drizzle-bid-ceiling-settings.store.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;

/**
 * Changing a bid ceiling against Postgres: the write, the rules that refuse it, and that the audit
 * callback runs in the same transaction (a failure there rolls the change back). Rows are written
 * as the owner; the store runs as the owner and as `api_app`, the role that serves the staff
 * routes, so a missing UPDATE grant fails here.
 */
describe.skipIf(!OWNER_URL)(
  "DrizzleBidCeilingSettingsStore (integration)",
  { timeout: 30_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(OWNER_URL!);
    const tag = randomUUID();
    const staffId = `ceiling-staff-${tag}`;
    const bidderId = `ceiling-bidder-${tag}`;
    const sellerId = randomUUID();
    const buyerId = randomUUID();
    const now = new Date();
    const hour = 3_600_000;
    const saleId = randomUUID();
    const otherSaleId = randomUUID();
    const lotIds: string[] = [];
    let savedDefault: string | undefined;
    const stores: [string, DrizzleBidCeilingSettingsStore][] = [
      ["owner", new DrizzleBidCeilingSettingsStore(owner)],
      ...(API_URL
        ? [["api_app", new DrizzleBidCeilingSettingsStore(createDb(API_URL))] as const]
        : []),
    ];

    const newLot = (fields: Partial<typeof lot.$inferInsert> = {}) => {
      const id = randomUUID();
      lotIds.push(id);
      return {
        id,
        title: `Ceiling ${id.slice(0, 4)}`,
        images: [],
        auctionType: "english" as const,
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(now.getTime() + 24 * hour),
        endTime: new Date(now.getTime() + 48 * hour),
        status: "scheduled" as const,
        sellerLegalEntityId: sellerId,
        createdAt: now,
        updatedAt: now,
        ...fields,
      };
    };
    const insertLot = async (fields: Partial<typeof lot.$inferInsert> = {}) => {
      const row = newLot(fields);
      await owner.insert(lot).values(row);
      return row.id;
    };
    const noRecord = async () => {};
    const input = (
      proposed: string | null,
      record: (tx: unknown, c: BidCeilingChange) => Promise<void> = noRecord,
    ) => ({
      proposed,
      userId: staffId,
      record,
    });

    beforeAll(async () => {
      const [setting] = await owner
        .select({ value: bidBiddingSetting.value })
        .from(bidBiddingSetting)
        .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY));
      savedDefault = setting?.value;
      for (const id of [staffId, bidderId]) {
        await owner.insert(user).values({
          id,
          name: id,
          email: `${id}@integration.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        });
      }
      for (const [id, kind] of [
        [sellerId, "private_collector"],
        [buyerId, "private_collector"],
      ] as const) {
        await owner.insert(legalEntity).values({
          id,
          displayName: `Ceiling ${id.slice(0, 4)}`,
          kind: "individual",
          subkind: kind,
          createdByUserId: staffId,
          status: "approved",
          createdAt: now,
          updatedAt: now,
        });
      }
      const saleFields = {
        status: "scheduled" as const,
        startTime: new Date(now.getTime() + 24 * hour),
        endTime: new Date(now.getTime() + 48 * hour),
        createdByLegalEntityId: sellerId,
      };
      await owner.insert(sale).values([
        { id: saleId, title: `Ceiling sale ${tag.slice(0, 4)}`, ...saleFields },
        { id: otherSaleId, title: `Ceiling other ${tag.slice(0, 4)}`, ...saleFields },
      ]);
    });

    afterAll(async () => {
      if (savedDefault !== undefined) {
        await owner
          .update(bidBiddingSetting)
          .set({ value: savedDefault, updatedBy: null })
          .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY));
      }
      await owner.delete(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
      await owner.delete(bid).where(inArray(bid.lotId, lotIds));
      await owner.delete(lot).where(inArray(lot.id, lotIds));
      await owner.delete(sale).where(inArray(sale.id, [saleId, otherSaleId]));
      await owner.delete(legalEntity).where(inArray(legalEntity.id, [sellerId, buyerId]));
      await owner.delete(user).where(inArray(user.id, [staffId, bidderId]));
    });

    describe.each(stores)("as %s", (_role, store) => {
      it("raises a lot's ceiling, reports what changed, and runs the audit callback in the transaction", async () => {
        const lotId = await insertLot({ saleId: otherSaleId });
        const seen: BidCeilingChange[] = [];
        const outcome = await store.changeLot(
          lotId,
          input("250000000", async (_tx, change) => void seen.push(change)),
        );
        expect(outcome).toMatchObject({
          outcome: "changed",
          change: {
            level: "lot",
            subjectId: lotId,
            saleId: otherSaleId,
            previous: null,
            value: "250000000.00",
          },
          view: { override: "250000000.00", effective: "250000000.00", inherited: "100000000.00" },
        });
        expect(seen).toHaveLength(1);
        const [row] = await owner.select({ c: lot.bidCeiling }).from(lot).where(eq(lot.id, lotId));
        expect(row?.c).toBe("250000000.00");
        expect((await store.viewLot(lotId))?.effective).toBe("250000000.00");
      });

      it("rolls the change back when the audit callback fails", async () => {
        const lotId = await insertLot();
        await expect(
          store.changeLot(
            lotId,
            input("300000000", async () => {
              throw new Error("audit write failed");
            }),
          ),
        ).rejects.toThrow("audit write failed");
        const [row] = await owner.select({ c: lot.bidCeiling }).from(lot).where(eq(lot.id, lotId));
        expect(row?.c).toBeNull();
      });

      it("refuses below the value it replaces, above the maximum, and below the lot's prices", async () => {
        const lotId = await insertLot({
          saleId,
          reservePrice: "5000.00",
          marketingDetails: { estimate: { low: "1.00", high: "120000000.00", currency: "GBP" } },
        });
        await owner.update(sale).set({ bidCeiling: "400000000.00" }).where(eq(sale.id, saleId));
        expect(await store.changeLot(lotId, input("300000000"))).toMatchObject({
          outcome: "refused",
          refusal: { code: "ceiling_below_current", details: { current: "400000000.00" } },
        });
        expect(await store.changeLot(lotId, input("1000000000.01"))).toMatchObject({
          outcome: "refused",
          refusal: { code: "ceiling_above_maximum", details: { maximum: "1000000000.00" } },
        });
        await owner.update(sale).set({ bidCeiling: null }).where(eq(sale.id, saleId));
        // The estimate is above the platform default, so a ceiling of the default alone is refused.
        expect(await store.changeLot(lotId, input("100000000"))).toMatchObject({
          outcome: "refused",
          refusal: {
            code: "ceiling_below_lot_prices",
            details: { required: "120000000.00", requiredFor: "high_estimate" },
          },
        });
        const [row] = await owner.select({ c: lot.bidCeiling }).from(lot).where(eq(lot.id, lotId));
        expect(row?.c).toBeNull();
      });

      it("refuses to clear a lot override while its current price is above what would then apply", async () => {
        const lotId = await insertLot({ bidCeiling: "300000000.00", currentPrice: "150000000.00" });
        expect(await store.changeLot(lotId, input(null))).toMatchObject({
          outcome: "refused",
          refusal: {
            code: "ceiling_below_current",
            details: {
              current: "100000000.00",
              required: "150000000.00",
              requiredFor: "current_price",
            },
          },
        });
      });

      it("refuses to clear a lot override while an open lot has a standing maximum above it", async () => {
        const lotId = await insertLot({ status: "active", bidCeiling: "300000000.00" });
        await owner.insert(absenteeBid).values({
          lotId,
          userId: bidderId,
          buyerLegalEntityId: buyerId,
          maxAmount: "200000000.00",
          status: "scheduled",
        });
        expect(await store.changeLot(lotId, input(null))).toMatchObject({
          outcome: "refused",
          refusal: { code: "ceiling_below_current", details: { requiredFor: "standing_maximum" } },
        });
      });

      it("clears an override that nothing depends on", async () => {
        const lotId = await insertLot({ bidCeiling: "300000000.00" });
        expect(await store.changeLot(lotId, input(null))).toMatchObject({
          outcome: "changed",
          change: { previous: "300000000.00", value: null },
          view: { override: null, effective: "100000000.00" },
        });
      });

      it("says unchanged for the value already stored, and writes no audit", async () => {
        const lotId = await insertLot({ bidCeiling: "300000000.00" });
        let recorded = 0;
        const outcome = await store.changeLot(
          lotId,
          input("300000000", async () => void recorded++),
        );
        expect(outcome.outcome).toBe("unchanged");
        expect(recorded).toBe(0);
      });

      it("answers not_found for a lot or sale that is not there", async () => {
        expect(await store.changeLot(randomUUID(), input("200000000"))).toEqual({
          outcome: "not_found",
        });
        expect(await store.changeSale(randomUUID(), input("200000000"))).toEqual({
          outcome: "not_found",
        });
        expect(await store.viewLot(randomUUID())).toBeNull();
        expect(await store.viewSale(randomUUID())).toBeNull();
      });

      it("changes a sale's ceiling with the same rules, and shows it on the lots in the sale", async () => {
        const lotId = await insertLot({ saleId: otherSaleId });
        expect(await store.changeSale(otherSaleId, input("50000000"))).toMatchObject({
          outcome: "refused",
          refusal: { code: "ceiling_below_current", details: { current: "100000000.00" } },
        });
        expect(await store.changeSale(otherSaleId, input("600000000"))).toMatchObject({
          outcome: "changed",
          change: { level: "sale", subjectId: otherSaleId, previous: null, value: "600000000.00" },
        });
        expect((await store.viewLot(lotId))?.effective).toBe("600000000.00");
        expect((await store.viewSale(otherSaleId))?.override).toBe("600000000.00");
      });

      it("refuses to clear a sale override while one of its lots would be stranded", async () => {
        await insertLot({ saleId: otherSaleId, currentPrice: "250000000.00" });
        const outcome = await store.changeSale(otherSaleId, input(null));
        expect(outcome).toMatchObject({
          outcome: "refused",
          refusal: { code: "ceiling_below_current", details: { required: "250000000.00" } },
        });
        // Once that lot no longer holds a high price, nothing is stranded and the override clears.
        await owner
          .update(lot)
          .set({ currentPrice: "100.00" })
          .where(eq(lot.currentPrice, "250000000.00"));
        expect((await store.changeSale(otherSaleId, input(null))).outcome).toBe("changed");
      });

      it("changes the platform default, lets it go down, and records who changed it", async () => {
        const seen: BidCeilingChange[] = [];
        const lowered = await store.changePlatformDefault(
          input("50000000", async (_tx, change) => void seen.push(change)),
        );
        expect(lowered).toMatchObject({
          outcome: "changed",
          change: {
            level: "platform",
            subjectId: BID_CEILING_DEFAULT_SETTING_KEY,
            value: "50000000.00",
          },
          view: {
            override: "50000000.00",
            effective: "50000000.00",
            platformDefault: "50000000.00",
          },
        });
        expect(seen).toHaveLength(1);
        const [row] = await owner
          .select({ value: bidBiddingSetting.value, by: bidBiddingSetting.updatedBy })
          .from(bidBiddingSetting)
          .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY));
        expect(row).toEqual({ value: "50000000.00", by: staffId });
        expect((await store.viewPlatform()).effective).toBe("50000000.00");
        expect(await store.changePlatformDefault(input("1000000001"))).toMatchObject({
          outcome: "refused",
          refusal: { code: "ceiling_above_maximum" },
        });
        expect((await store.changePlatformDefault(input("100000000"))).outcome).toBe("changed");
      });
    });
  },
);
