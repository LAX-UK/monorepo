import type { Database } from "@auction/db";
import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import {
  BID_CEILING_DEFAULT_SETTING_KEY,
  absenteeBid,
  bid,
  bidBiddingSetting,
  lot,
  sale,
} from "@auction/db/schema";
import {
  type BidCeilingPriceKind,
  type LotCeilingPrices,
  TECHNICAL_MAXIMUM_BID_CEILING,
  decideBidCeilingChange,
  effectiveCeiling,
  minorUnitsToMoneyString,
  parseMoneyToMinorUnits,
} from "@auction/domain";
import { and, eq, inArray, sql } from "drizzle-orm";
import type {
  BidCeilingChange,
  BidCeilingChangeInput,
  BidCeilingChangeOutcome,
  BidCeilingView,
  IBidCeilingSettingsStore,
} from "../interfaces/bid-ceiling-settings.store.js";
import { usablePlatformDefault } from "./drizzle-bid-ceiling.reader.js";

type Conn = Pick<Database, "select" | "update" | "insert">;

/** The lot's estimate as stored: `estimate.high` today, `estimateHigh` on older rows. */
function estimateHighOf(details: unknown): string | null {
  const d = (details ?? {}) as { estimate?: { high?: string }; estimateHigh?: string };
  const high = d.estimate?.high ?? d.estimateHigh ?? null;
  return high && /^\d+(\.\d{1,2})?$/.test(high.trim()) ? high.trim() : null;
}

const money = (value: string | null | undefined): string | null =>
  value != null && value !== "" ? minorUnitsToMoneyString(parseMoneyToMinorUnits(value)) : null;

/** Reads and changes `lot.bid_ceiling`, `sale.bid_ceiling` and the platform default, one transaction each. */
export class DrizzleBidCeilingSettingsStore implements IBidCeilingSettingsStore {
  constructor(private readonly db: Database) {}

  async viewPlatform(): Promise<BidCeilingView> {
    const stored = await this.storedPlatform(this.db);
    const effective = effectiveCeiling({ platformDefault: stored });
    return {
      override: stored,
      effective,
      inherited: effective,
      platformDefault: effective,
      maximum: TECHNICAL_MAXIMUM_BID_CEILING,
    };
  }

  async viewSale(saleId: string): Promise<BidCeilingView | null> {
    const [row] = await this.db
      .select({ override: sale.bidCeiling })
      .from(sale)
      .where(and(eq(sale.id, saleId), saleNotDeleted()))
      .limit(1);
    if (!row) return null;
    return this.saleView(row.override, await this.storedPlatform(this.db));
  }

  async viewLot(lotId: string): Promise<BidCeilingView | null> {
    const [row] = await this.db
      .select({ override: lot.bidCeiling, saleOverride: sale.bidCeiling })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .where(and(eq(lot.id, lotId), lotNotDeleted()))
      .limit(1);
    if (!row) return null;
    return this.lotView(row.override, row.saleOverride, await this.storedPlatform(this.db));
  }

  async changePlatformDefault(input: BidCeilingChangeInput): Promise<BidCeilingChangeOutcome> {
    return this.db.transaction(async (tx) => {
      // Lock the row, so two administrators changing it at once are decided one after the other.
      await tx
        .select({ key: bidBiddingSetting.key })
        .from(bidBiddingSetting)
        .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY))
        .for("update");
      const stored = await this.storedPlatform(tx);
      const decision = decideBidCeilingChange({
        level: "platform",
        proposed: input.proposed,
        currentOverride: stored,
        inheritedCeiling: effectiveCeiling({ platformDefault: stored }),
      });
      if (!decision.ok) return { outcome: "refused", refusal: decision.refusal };
      const view = (value: string | null) => this.platformViewOf(value);
      if (!decision.changed) return { outcome: "unchanged", view: view(stored) };
      await tx
        .insert(bidBiddingSetting)
        .values({
          key: BID_CEILING_DEFAULT_SETTING_KEY,
          value: decision.value ?? "",
          updatedBy: input.userId,
        })
        .onConflictDoUpdate({
          target: bidBiddingSetting.key,
          set: { value: decision.value ?? "", updatedAt: new Date(), updatedBy: input.userId },
        });
      const change: BidCeilingChange = {
        level: "platform",
        subjectId: BID_CEILING_DEFAULT_SETTING_KEY,
        saleId: null,
        previous: stored ?? effectiveCeiling({ platformDefault: null }),
        value: decision.value,
      };
      await input.record(tx, change);
      return { outcome: "changed", change, view: view(decision.value) };
    });
  }

  async changeSale(saleId: string, input: BidCeilingChangeInput): Promise<BidCeilingChangeOutcome> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ override: sale.bidCeiling })
        .from(sale)
        .where(and(eq(sale.id, saleId), saleNotDeleted()))
        .for("update")
        .limit(1);
      if (!row) return { outcome: "not_found" };
      const platform = await this.storedPlatform(tx);
      const inherited = effectiveCeiling({ platformDefault: platform });
      const decision = decideBidCeilingChange({
        level: "sale",
        proposed: input.proposed,
        currentOverride: money(row.override),
        inheritedCeiling: inherited,
        highestAtStake:
          input.proposed === null ? await this.saleStake(tx, saleId, inherited) : null,
      });
      if (!decision.ok) return { outcome: "refused", refusal: decision.refusal };
      if (!decision.changed) {
        return { outcome: "unchanged", view: this.saleView(row.override, platform) };
      }
      await tx
        .update(sale)
        .set({ bidCeiling: decision.value, updatedAt: new Date() })
        .where(eq(sale.id, saleId));
      const change: BidCeilingChange = {
        level: "sale",
        subjectId: saleId,
        saleId,
        previous: money(row.override),
        value: decision.value,
      };
      await input.record(tx, change);
      return { outcome: "changed", change, view: this.saleView(decision.value, platform) };
    });
  }

  async changeLot(lotId: string, input: BidCeilingChangeInput): Promise<BidCeilingChangeOutcome> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          saleId: lot.saleId,
          override: lot.bidCeiling,
          startingPrice: lot.startingPrice,
          reservePrice: lot.reservePrice,
          buyNowPrice: lot.buyNowPrice,
          currentPrice: lot.currentPrice,
          status: lot.status,
          marketingDetails: lot.marketingDetails,
        })
        .from(lot)
        .where(and(eq(lot.id, lotId), lotNotDeleted()))
        .for("update")
        .limit(1);
      if (!row) return { outcome: "not_found" };
      const [saleRow] = row.saleId
        ? await tx.select({ override: sale.bidCeiling }).from(sale).where(eq(sale.id, row.saleId))
        : [];
      const platform = await this.storedPlatform(tx);
      const inherited = effectiveCeiling({
        saleOverride: saleRow?.override ?? null,
        platformDefault: platform,
      });
      const prices: LotCeilingPrices = {
        startingPrice: row.startingPrice,
        reservePrice: row.reservePrice,
        buyNowPrice: row.buyNowPrice,
        estimateHigh: estimateHighOf(row.marketingDetails),
      };
      const decision = decideBidCeilingChange({
        level: "lot",
        proposed: input.proposed,
        currentOverride: money(row.override),
        inheritedCeiling: inherited,
        lotPrices: prices,
        highestAtStake:
          input.proposed === null
            ? await this.lotStake(tx, lotId, row.currentPrice, row.status === "active")
            : null,
      });
      if (!decision.ok) return { outcome: "refused", refusal: decision.refusal };
      const view = (value: string | null) =>
        this.lotView(value, saleRow?.override ?? null, platform);
      if (!decision.changed) return { outcome: "unchanged", view: view(row.override) };
      await tx
        .update(lot)
        .set({ bidCeiling: decision.value, updatedAt: new Date() })
        .where(eq(lot.id, lotId));
      const change: BidCeilingChange = {
        level: "lot",
        subjectId: lotId,
        saleId: row.saleId,
        previous: money(row.override),
        value: decision.value,
      };
      await input.record(tx, change);
      return { outcome: "changed", change, view: view(decision.value) };
    });
  }

  /** The most a lot has at stake: its current price, and (while open) any standing maximum. */
  private async lotStake(
    conn: Conn,
    lotId: string,
    currentPrice: string,
    open: boolean,
  ): Promise<{ amount: string; kind: BidCeilingPriceKind } | null> {
    const stakes = await this.stakesByLot(conn, open ? [lotId] : []);
    const stake = stakes.get(lotId);
    const price = parseMoneyToMinorUnits(currentPrice);
    const maximum = stake?.maximum ?? 0n;
    if (maximum > price) {
      return { amount: minorUnitsToMoneyString(maximum), kind: "standing_maximum" };
    }
    return price > 0n ? { amount: minorUnitsToMoneyString(price), kind: "current_price" } : null;
  }

  /**
   * The worst lot a sale override would strand: one whose price or maximum is above what it would
   * then be (the larger of the platform default and the lot's own override).
   */
  private async saleStake(
    conn: Conn,
    saleId: string,
    platform: string,
  ): Promise<{ amount: string; kind: BidCeilingPriceKind } | null> {
    const lots = await conn
      .select({
        id: lot.id,
        currentPrice: lot.currentPrice,
        override: lot.bidCeiling,
        status: lot.status,
      })
      .from(lot)
      .where(and(eq(lot.saleId, saleId), lotNotDeleted()));
    const open = lots.filter((l) => l.status === "active").map((l) => l.id);
    const stakes = await this.stakesByLot(conn, open);
    const floor = parseMoneyToMinorUnits(platform);
    let worst: { minor: bigint; kind: BidCeilingPriceKind } | null = null;
    for (const l of lots) {
      const own = l.override ? parseMoneyToMinorUnits(l.override) : 0n;
      const after = own > floor ? own : floor;
      const price = parseMoneyToMinorUnits(l.currentPrice);
      const maximum = stakes.get(l.id)?.maximum ?? 0n;
      const [minor, kind] =
        maximum > price
          ? ([maximum, "standing_maximum"] as const)
          : ([price, "current_price"] as const);
      if (minor > after && (worst === null || minor > worst.minor)) worst = { minor, kind };
    }
    return worst ? { amount: minorUnitsToMoneyString(worst.minor), kind: worst.kind } : null;
  }

  /** The highest standing maximum on each open lot: an auto-bid maximum or a scheduled absentee bid. */
  private async stakesByLot(
    conn: Conn,
    openLotIds: readonly string[],
  ): Promise<Map<string, { maximum: bigint }>> {
    const result = new Map<string, { maximum: bigint }>();
    if (openLotIds.length === 0) return result;
    const [auto, absentee] = await Promise.all([
      conn
        .select({ lotId: bid.lotId, top: sql<string | null>`max(${bid.maxAutoBidAmount})` })
        .from(bid)
        .where(inArray(bid.lotId, [...openLotIds]))
        .groupBy(bid.lotId),
      conn
        .select({
          lotId: absenteeBid.lotId,
          top: sql<string | null>`max(${absenteeBid.maxAmount})`,
        })
        .from(absenteeBid)
        .where(
          and(inArray(absenteeBid.lotId, [...openLotIds]), eq(absenteeBid.status, "scheduled")),
        )
        .groupBy(absenteeBid.lotId),
    ]);
    for (const row of [...auto, ...absentee]) {
      if (row.top == null) continue;
      const minor = parseMoneyToMinorUnits(row.top);
      const held = result.get(row.lotId)?.maximum ?? 0n;
      if (minor > held) result.set(row.lotId, { maximum: minor });
    }
    return result;
  }

  private async storedPlatform(conn: Pick<Database, "select">): Promise<string | null> {
    const [row] = await conn
      .select({ value: bidBiddingSetting.value })
      .from(bidBiddingSetting)
      .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY))
      .limit(1);
    const usable = usablePlatformDefault(row?.value);
    return usable ? minorUnitsToMoneyString(parseMoneyToMinorUnits(usable)) : null;
  }

  private platformViewOf(stored: string | null): BidCeilingView {
    const effective = effectiveCeiling({ platformDefault: stored });
    return {
      override: stored,
      effective,
      inherited: effective,
      platformDefault: effective,
      maximum: TECHNICAL_MAXIMUM_BID_CEILING,
    };
  }

  private saleView(override: string | null, platformStored: string | null): BidCeilingView {
    const platformDefault = effectiveCeiling({ platformDefault: platformStored });
    return {
      override: money(override),
      effective: effectiveCeiling({ saleOverride: override, platformDefault: platformStored }),
      inherited: platformDefault,
      platformDefault,
      maximum: TECHNICAL_MAXIMUM_BID_CEILING,
    };
  }

  private lotView(
    override: string | null,
    saleOverride: string | null,
    platformStored: string | null,
  ): BidCeilingView {
    return {
      override: money(override),
      effective: effectiveCeiling({
        lotOverride: override,
        saleOverride,
        platformDefault: platformStored,
      }),
      inherited: effectiveCeiling({ saleOverride, platformDefault: platformStored }),
      platformDefault: effectiveCeiling({ platformDefault: platformStored }),
      maximum: TECHNICAL_MAXIMUM_BID_CEILING,
    };
  }
}
