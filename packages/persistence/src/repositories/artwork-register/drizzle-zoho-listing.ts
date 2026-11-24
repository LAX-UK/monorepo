import type { ConsignorForZoho, OfferState } from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import {
  artworkConsignorLink,
  atgLotLink,
  domainEventDelivery,
  lot,
  privateSaleDeal,
  artworkRegister as register,
  artworkRegisterEvent as registerEvent,
  sale,
  shopParty,
  zohoListingSyncRun,
} from "@auction/db/schema";
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import type {
  IZohoListingLock,
  IZohoListingRunReader,
  IZohoListingRunStore,
  IZohoListingSaleStartMark,
  IZohoListingSourceReader,
  IZohoStatusSourceReader,
  ListingLot,
  ListingMove,
  RegisterListingSource,
  RegisterStatusSource,
  ZohoListingRun,
} from "../../interfaces/zoho-listing.js";
import { toEntry } from "./artwork-register.mapper.js";

const OPEN_LOT_STATUSES = ["draft", "scheduled", "active"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The delivery consumers that write to Zoho Products for the register. */
export const ZOHO_PRODUCT_WRITE_CONSUMERS = [
  "zoho_artwork_writeback",
  "zoho_artwork_listing",
  "zoho_artwork_location",
];

function stateOf(value: unknown): OfferState | null {
  const state = value && typeof value === "object" ? (value as { state?: unknown }).state : null;
  return typeof state === "string" ? (state as OfferState) : null;
}

/** The estimate in a lot's marketing details (`LotMarketingDetails.estimate`), or null. */
function estimateOf(
  details: Record<string, unknown> | null,
): NonNullable<ListingLot["estimate"]> | null {
  const estimate = details?.estimate as Record<string, unknown> | undefined;
  if (!estimate || typeof estimate !== "object") return null;
  const { low, high, currency } = estimate;
  if (typeof low !== "string" || typeof high !== "string") return null;
  return { low, high, currency: typeof currency === "string" ? currency : null };
}

type LotRow = {
  id: string;
  registerId: string | null;
  title: string;
  lotNumber: number | null;
  status: ListingLot["status"];
  deletedAt: Date | null;
  atgSold: boolean | null;
  marketingDetails: Record<string, unknown> | null;
  saleId: string | null;
  saleTitle: string | null;
  saleStatus: NonNullable<ListingLot["sale"]>["status"] | null;
  saleStart: Date | null;
  saleEnd: Date | null;
  saleIsTest: boolean | null;
};

function toLot(row: LotRow): ListingLot {
  const hasSale =
    row.saleId !== null &&
    row.saleTitle !== null &&
    row.saleStatus !== null &&
    row.saleStart !== null &&
    row.saleEnd !== null;
  return {
    id: row.id,
    title: row.title,
    lotNumber: row.lotNumber,
    status: row.status,
    deleted: row.deletedAt !== null,
    soldOnAtg: row.atgSold === true,
    estimate: estimateOf(row.marketingDetails),
    sale: hasSale
      ? {
          id: row.saleId as string,
          title: row.saleTitle as string,
          status: row.saleStatus as NonNullable<ListingLot["sale"]>["status"],
          startTime: row.saleStart as Date,
          endTime: row.saleEnd as Date,
          isTest: row.saleIsTest === true,
        }
      : null,
  };
}

/** Register, LAX Bid lot and sale, and private sale reads for the LAX listing on Zoho. */
export class DrizzleZohoListingSourceReader
  implements IZohoListingSourceReader, IZohoStatusSourceReader
{
  constructor(private readonly db: Database) {}

  async read(registerIds: readonly string[]): Promise<RegisterListingSource[]> {
    const ids = [...new Set(registerIds)].filter((id) => UUID.test(id));
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(register)
      .where(and(inArray(register.id, ids), inArray(register.kind, ["original", "object"])));
    if (rows.length === 0) return [];
    const entries = rows.map(toEntry);
    const found = entries.map((entry) => entry.id);

    const [moves, lots, deals, consignors] = await Promise.all([
      this.latestMoves(found),
      this.lotsFor(entries),
      this.dealsFor(entries),
      this.consignorsOf(entries.filter((entry) => entry.kind === "object").map((e) => e.id)),
    ]);
    return entries.map((entry) => ({
      entry,
      lastMove: moves.get(entry.id) ?? null,
      lot: lots.get(entry.id) ?? null,
      privateSale: deals.get(entry.id) ?? null,
      ...(entry.kind === "object" ? { consignor: consignors.get(entry.id) ?? null } : {}),
    }));
  }

  async readStatusSources(registerIds: readonly string[]): Promise<RegisterStatusSource[]> {
    const ids = [...new Set(registerIds)].filter((id) => UUID.test(id));
    if (ids.length === 0) return [];
    const rows = await this.db.select().from(register).where(inArray(register.id, ids));
    if (rows.length === 0) return [];
    const entries = rows.map(toEntry);
    const moves = await this.latestMoves(entries.map((entry) => entry.id));
    return entries.map((entry) => ({ entry, lastMove: moves.get(entry.id) ?? null }));
  }

  async registerIdsForLot(lotId: string): Promise<string[]> {
    if (!UUID.test(lotId)) return [];
    const rows = await this.db
      .select({ registerId: lot.artworkRegisterId })
      .from(lot)
      .where(eq(lot.id, lotId))
      .limit(1);
    return rows.flatMap((row) => (row.registerId ? [row.registerId] : []));
  }

  async registerIdsForSale(saleId: string): Promise<string[]> {
    if (!UUID.test(saleId)) return [];
    const rows = await this.db
      .selectDistinct({ registerId: lot.artworkRegisterId })
      .from(lot)
      .where(and(eq(lot.saleId, saleId), sql`${lot.artworkRegisterId} IS NOT NULL`));
    return rows.flatMap((row) => (row.registerId ? [row.registerId] : []));
  }

  async registerIdsForSalesStartedBetween(
    window: { from: Date; to: Date },
    after: string | null,
    limit: number,
  ): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ registerId: lot.artworkRegisterId })
      .from(lot)
      .innerJoin(sale, eq(sale.id, lot.saleId))
      .where(
        and(
          eq(sale.status, "scheduled"),
          isNull(sale.deletedAt),
          isNull(lot.deletedAt),
          gt(sale.startTime, window.from),
          lte(sale.startTime, window.to),
          sql`${lot.artworkRegisterId} IS NOT NULL`,
          after ? gt(lot.artworkRegisterId, after) : sql`TRUE`,
        ),
      )
      .orderBy(asc(lot.artworkRegisterId))
      .limit(limit);
    return rows.flatMap((row) => (row.registerId ? [row.registerId] : []));
  }

  async registerIdsForLaxArtListing(artworkId: string): Promise<string[]> {
    if (!UUID.test(artworkId)) return [];
    // Offered through the listing, or the listing was drafted from the record.
    const rows = await this.db
      .selectDistinct({ registerId: register.id })
      .from(register)
      .leftJoin(
        registerEvent,
        and(
          eq(registerEvent.registerId, register.id),
          eq(registerEvent.type, "lax_art_draft_created"),
        ),
      )
      .where(
        or(
          and(eq(register.offerRefKind, "shop_artwork"), eq(register.offerRefId, artworkId)),
          sql`${registerEvent.payload}->>'artworkId' = ${artworkId}`,
        ),
      );
    return rows.map((row) => row.registerId);
  }

  async pageOriginals(after: string | null, limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ id: register.id })
      .from(register)
      .where(
        and(
          inArray(register.kind, ["original", "object"]),
          after ? gt(register.id, after) : sql`TRUE`,
        ),
      )
      .orderBy(asc(register.id))
      .limit(limit);
    return rows.map((row) => row.id);
  }

  /** The newest offer move per record. */
  private async latestMoves(ids: string[]): Promise<Map<string, ListingMove>> {
    const rows = await this.db
      .selectDistinctOn([registerEvent.registerId], {
        registerId: registerEvent.registerId,
        payload: registerEvent.payload,
        createdAt: registerEvent.createdAt,
      })
      .from(registerEvent)
      .where(and(inArray(registerEvent.registerId, ids), eq(registerEvent.type, "offer_moved")))
      .orderBy(registerEvent.registerId, desc(registerEvent.createdAt), desc(registerEvent.id));
    const moves = new Map<string, ListingMove>();
    for (const row of rows) {
      const to = stateOf(row.payload.to);
      if (to) moves.set(row.registerId, { at: row.createdAt, from: stateOf(row.payload.from), to });
    }
    return moves;
  }

  /**
   * The lot each record is offered in (its reference, kept after the sale), or else its open lot,
   * which for a record not yet offered is the draft lot staff are preparing.
   */
  private async lotsFor(
    entries: RegisterListingSource["entry"][],
  ): Promise<Map<string, ListingLot>> {
    const byRef = new Map<string, string>();
    for (const entry of entries) {
      const ref = entry.offer.ref;
      if (ref?.kind === "bid_lot" && UUID.test(ref.id)) byRef.set(ref.id, entry.id);
    }
    const ids = entries.map((entry) => entry.id);
    const refIds = [...byRef.keys()];
    const rows: LotRow[] = await this.db
      .select({
        id: lot.id,
        registerId: lot.artworkRegisterId,
        title: lot.title,
        lotNumber: lot.lotNumber,
        status: lot.status,
        deletedAt: lot.deletedAt,
        atgSold: atgLotLink.sold,
        marketingDetails: lot.marketingDetails,
        saleId: sale.id,
        saleTitle: sale.title,
        saleStatus: sale.status,
        saleStart: sale.startTime,
        saleEnd: sale.endTime,
        saleIsTest: sale.isTest,
      })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .leftJoin(atgLotLink, eq(atgLotLink.lotId, lot.id))
      .where(
        or(
          refIds.length > 0 ? inArray(lot.id, refIds) : sql`FALSE`,
          and(
            inArray(lot.artworkRegisterId, ids),
            isNull(lot.deletedAt),
            inArray(lot.status, [...OPEN_LOT_STATUSES]),
          ),
        ),
      );
    const lots = new Map<string, ListingLot>();
    // The referenced lot wins over an open one.
    for (const row of rows) {
      const viaRef = byRef.get(row.id);
      if (viaRef) lots.set(viaRef, toLot(row));
    }
    for (const row of rows) {
      if (row.registerId && !lots.has(row.registerId) && !byRef.has(row.id)) {
        lots.set(row.registerId, toLot(row));
      }
    }
    return lots;
  }

  /** Each Bid item's consignor now: the newest consignor link, with the client's name. */
  private async consignorsOf(ids: string[]): Promise<Map<string, ConsignorForZoho>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .selectDistinctOn([artworkConsignorLink.registerId], {
        registerId: artworkConsignorLink.registerId,
        consignor: artworkConsignorLink.consignor,
        partyId: artworkConsignorLink.partyId,
        name: shopParty.displayName,
      })
      .from(artworkConsignorLink)
      .leftJoin(shopParty, eq(shopParty.id, artworkConsignorLink.partyId))
      .where(inArray(artworkConsignorLink.registerId, ids))
      .orderBy(artworkConsignorLink.registerId, desc(artworkConsignorLink.setAt));
    const consignors = new Map<string, ConsignorForZoho>();
    for (const row of rows) {
      if (row.consignor === "lax") consignors.set(row.registerId, { kind: "lax" });
      else if (row.partyId) {
        consignors.set(row.registerId, {
          kind: "client",
          partyId: row.partyId,
          name: row.name ?? "",
        });
      }
    }
    return consignors;
  }

  private async dealsFor(
    entries: RegisterListingSource["entry"][],
  ): Promise<Map<string, { id: string; reference: string }>> {
    const byDeal = new Map<string, string>();
    for (const entry of entries) {
      const ref = entry.offer.ref;
      if (ref?.kind === "private_sale" && UUID.test(ref.id)) byDeal.set(ref.id, entry.id);
    }
    if (byDeal.size === 0) return new Map();
    const rows = await this.db
      .select({ id: privateSaleDeal.id, reference: privateSaleDeal.reference })
      .from(privateSaleDeal)
      .where(inArray(privateSaleDeal.id, [...byDeal.keys()]));
    const deals = new Map<string, { id: string; reference: string }>();
    for (const row of rows) {
      const registerId = byDeal.get(row.id);
      if (registerId) deals.set(registerId, row);
    }
    return deals;
  }
}

/** The one pooled connection the lock is held on. */
type LockClient = {
  query(text: string, params?: unknown[]): Promise<unknown>;
  release(destroy?: boolean): void;
  on(event: "error", listener: (error: Error) => void): unknown;
  off(event: "error", listener: (error: Error) => void): unknown;
};
/** The pg pool the lock checks its connection out of: the root database's `$client`. */
export type ZohoListingLockPool = { connect(): Promise<LockClient> };

/**
 * The pg pool behind a root `drizzle(pool)` database, for `DrizzleZohoListingLock`. A transaction
 * has no pool of its own (and the lock must not be held inside one), so it is refused here.
 */
export function zohoListingLockPool(db: Database): ZohoListingLockPool {
  const pool = (db as unknown as { $client?: ZohoListingLockPool }).$client;
  if (typeof pool?.connect !== "function") {
    throw new Error(
      "zohoListingLockPool: the database has no pg pool ($client); pass the root database, not a transaction",
    );
  }
  return pool;
}

/** The advisory-lock key for one register entry, shared by every Zoho Products writer. */
export function zohoListingLockKey(registerId: string): string {
  return `zoho_listing:${registerId}`;
}

/**
 * Per-artwork session-level advisory locks on one dedicated pool connection, taken in id order so
 * two holders of overlapping sets can never deadlock, and unlocked explicitly when `fn` settles.
 *
 * No transaction is open while `fn` runs. `fn` makes Zoho HTTP calls for a whole batch, so a
 * transaction-scoped lock would leave its connection idle in transaction for that long, where an
 * `idle_in_transaction_session_timeout` aborts it after the Zoho writes were sent. If unlocking
 * fails, the connection is destroyed instead of returned, which ends the session and its locks.
 */
export class DrizzleZohoListingLock implements IZohoListingLock {
  constructor(private readonly pool: ZohoListingLockPool) {
    if (typeof pool?.connect !== "function") {
      throw new Error(
        "DrizzleZohoListingLock: needs the pg pool (see zohoListingLockPool), not a database or transaction",
      );
    }
  }

  async withLock<T>(registerIds: readonly string[], fn: () => Promise<T>): Promise<T> {
    const keys = [...new Set(registerIds)].sort().map(zohoListingLockKey);
    const client = await this.pool.connect();
    const held: string[] = [];
    // A connection that failed mid-lock (or mid-unlock) is not reused: dropping it ends the session.
    let destroy = false;
    // pg-pool drops its idle 'error' listener on checkout. Without one of our own, a server that
    // drops this connection while `fn` runs emits an unhandled 'error' that can crash the process.
    // The session (and its locks) is gone anyway, so just mark the connection for destruction.
    const onError = () => {
      destroy = true;
    };
    client.on("error", onError);
    try {
      for (const key of keys) {
        try {
          await client.query("select pg_advisory_lock(hashtext($1))", [key]);
        } catch (error) {
          destroy = true;
          throw error;
        }
        held.push(key);
      }
      return await fn();
    } finally {
      for (const key of destroy ? [] : held.reverse()) {
        try {
          await client.query("select pg_advisory_unlock(hashtext($1))", [key]);
        } catch {
          destroy = true;
          break;
        }
      }
      client.off("error", onError);
      client.release(destroy);
    }
  }
}

/** The nightly listing pass's summaries, and what LAX Admin reads of them. */
/**
 * The sale-start pass keeps its high-water mark in one row of the run table, so it needs no table
 * of its own. The row is never a run: `latestRun` skips it.
 */
export const SALE_START_MARK_RUN_ID = "sale-start:high-water-mark";

export class DrizzleZohoListingRunStore
  implements IZohoListingRunStore, IZohoListingRunReader, IZohoListingSaleStartMark
{
  constructor(private readonly db: Database) {}

  async record(run: ZohoListingRun): Promise<void> {
    const values = {
      mode: run.mode,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      checked: run.checked,
      changed: run.changed,
      unchanged: run.unchanged,
      failed: run.failed,
      failures: run.failures,
    };
    await this.db
      .insert(zohoListingSyncRun)
      .values({ runId: run.runId, ...values })
      .onConflictDoUpdate({ target: zohoListingSyncRun.runId, set: values });
  }

  async latestRun(): Promise<ZohoListingRun | null> {
    const [row] = await this.db
      .select()
      .from(zohoListingSyncRun)
      .where(ne(zohoListingSyncRun.runId, SALE_START_MARK_RUN_ID))
      .orderBy(desc(zohoListingSyncRun.finishedAt))
      .limit(1);
    return row ?? null;
  }

  async lastCoveredTo(): Promise<Date | null> {
    const [row] = await this.db
      .select({ at: zohoListingSyncRun.finishedAt })
      .from(zohoListingSyncRun)
      .where(eq(zohoListingSyncRun.runId, SALE_START_MARK_RUN_ID))
      .limit(1);
    return row?.at ?? null;
  }

  async markCoveredTo(to: Date): Promise<void> {
    const values = {
      mode: "live" as const,
      startedAt: to,
      finishedAt: to,
      checked: 0,
      changed: 0,
      unchanged: 0,
      failed: 0,
      failures: [],
    };
    await this.db
      .insert(zohoListingSyncRun)
      .values({ runId: SALE_START_MARK_RUN_ID, ...values })
      .onConflictDoUpdate({
        target: zohoListingSyncRun.runId,
        set: values,
        // Never backwards, even if two runs ever overlapped.
        setWhere: lt(zohoListingSyncRun.finishedAt, to),
      });
  }

  async countFailedDeliveries(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(domainEventDelivery)
      .where(
        and(
          inArray(domainEventDelivery.consumer, ZOHO_PRODUCT_WRITE_CONSUMERS),
          eq(domainEventDelivery.status, "dead_lettered"),
        ),
      );
    return row?.count ?? 0;
  }
}
