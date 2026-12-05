/**
 * One sale that runs on ATG, for the staff Sales list on the test environment, which has no ATG
 * credentials. It is a draft in LAX linked to a made-up private-test auction (so it is never
 * public) and was last polled when the seed ran. With ATG sync off on test, staff see it as Live
 * with "ATG sync is off here", so it never turns "Not confirmed".
 *
 * Idempotent: fixed ids and `on conflict` writes; the dates and the last poll refresh on every
 * run. Never deletes. Test and local databases only.
 */
import { parseBooleanFlag } from "@auction/validators";
import { sql } from "drizzle-orm";
import { atgAuctionLink, atgLotLink, lot, sale } from "../../schema/index.js";
import { DEMO_IDS } from "./demo-topup-ids.js";
import type { Db } from "./demo-topup-seed.js";

export const ATG_FIXTURE_SALE_ID = DEMO_IDS.sale(90);
const FIXTURE_LOT_COUNT = 3;
const HOUR_MS = 60 * 60 * 1000;

/** Whether the ATG integration is switched on in this environment, as the API reads the flag. */
export function isAtgSyncEnabled(flag: string | undefined): boolean {
  return parseBooleanFlag(flag) === true;
}

/**
 * Skipped where ATG sync is enabled: a database with ATG credentials would poll the made-up
 * auction id, and the fixture's "polled at seed time" would turn stale and then fail.
 */
export async function ensureAtgFixture(
  db: Db,
  now: number,
  sellerEntityId: string,
  atgSyncFlag: string | undefined = process.env.ATG_SYNC_ENABLED,
) {
  if (isAtgSyncEnabled(atgSyncFlag)) return;
  const startTime = new Date(now - 24 * HOUR_MS);
  // Timed auctions are sent with their first lot's end as the sale's end.
  const endTime = new Date(now + 48 * HOUR_MS);
  const polledAt = new Date(now);

  await db
    .insert(sale)
    .values({
      id: ATG_FIXTURE_SALE_ID,
      title: "Studio Ceramics (on ATG, test)",
      startTime,
      endTime,
      createdByLegalEntityId: sellerEntityId,
    })
    .onConflictDoUpdate({
      target: sale.id,
      set: { startTime, endTime, updatedAt: sql`now()` },
    });

  await db
    .insert(atgAuctionLink)
    .values({
      saleId: ATG_FIXTURE_SALE_ID,
      atgAuctionId: "atg-test-fixture-1",
      remoteStatus: "published",
      auctionType: "Timed",
      distribution: "private_test",
      publishedAt: startTime,
      lastPolledAt: polledAt,
    })
    .onConflictDoUpdate({
      target: atgAuctionLink.saleId,
      set: { lastPolledAt: polledAt, publishedAt: startTime, updatedAt: sql`now()` },
    });

  const lots = Array.from({ length: FIXTURE_LOT_COUNT }, (_, index) => ({
    id: DEMO_IDS.lot(9000 + index),
    saleId: ATG_FIXTURE_SALE_ID,
    lotNumber: index + 1,
    title: `Stoneware vessel ${index + 1}`,
    sellerLegalEntityId: sellerEntityId,
    auctionType: "english" as const,
    startingPrice: "100",
    currentPrice: "100",
    startTime,
    endTime,
  }));
  await db.insert(lot).values(lots).onConflictDoNothing();
  await db
    .insert(atgLotLink)
    .values(
      lots.map((row, index) => ({
        lotId: row.id,
        saleId: ATG_FIXTURE_SALE_ID,
        atgLotId: `atg-test-fixture-lot-${index + 1}`,
        status: "1",
        lastPolledAt: polledAt,
      })),
    )
    .onConflictDoUpdate({ target: atgLotLink.lotId, set: { lastPolledAt: polledAt } });
}
