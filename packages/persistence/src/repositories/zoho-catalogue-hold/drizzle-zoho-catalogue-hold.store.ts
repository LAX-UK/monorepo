import {
  type CatalogueHold,
  type CodeRegistry,
  HOLD_REASONS,
  type HoldReason,
  type HoldWaitsFor,
  holdKey,
} from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import {
  artworkCodeRegistryArtist as artistTable,
  artworkCodeRegistryCollection as collectionTable,
  zohoCatalogueHold as holdTable,
  artworkCodeRegistryMaker as makerTable,
} from "@auction/db/schema";
import { and, asc, count, eq, gt, inArray, isNull, min, sql } from "drizzle-orm";
import type {
  CodeRegistryActor,
  ICodeRegistryStore,
  IZohoCatalogueHoldStore,
  ZohoCatalogueHoldModule,
  ZohoCatalogueHoldReconcile,
  ZohoCatalogueOpenHold,
} from "../../interfaces/zoho-catalogue-hold.js";

const isHoldReason = (value: string): value is HoldReason =>
  (HOLD_REASONS as readonly string[]).includes(value);

function toOpenHold(row: typeof holdTable.$inferSelect): ZohoCatalogueOpenHold {
  return {
    module: row.module,
    zohoRecordId: row.zohoRecordId,
    holdKey: row.holdKey,
    field: row.field,
    // A reason a later release removed still reads as the record's hold, never as a crash.
    reason: (isHoldReason(row.reason) ? row.reason : "unknown_code") as HoldReason,
    zohoValue: row.zohoValue ?? null,
    laxValue: row.laxValue ?? null,
    waitsFor: row.waitsFor as HoldWaitsFor,
    message: row.message,
    scopeRef: row.scopeRef,
    zohoModifiedAt: row.zohoModifiedAt,
    openedAt: row.openedAt,
    checkedAt: row.checkedAt,
  };
}

/** A hold value as jsonb: `undefined` becomes null, so a key is never missing. */
const json = (value: unknown) => (value === undefined ? null : value);

/**
 * The hold store (0413). One transaction per record; a row lock on the record's open holds is not
 * needed because the live sync applies a record under its record lock, and the partial unique index
 * refuses a second open hold for the same key whatever happens.
 */
export class DrizzleZohoCatalogueHoldStore implements IZohoCatalogueHoldStore {
  constructor(private readonly db: Database) {}

  async reconcile(input: ZohoCatalogueHoldReconcile) {
    const wanted = new Map<string, CatalogueHold>();
    for (const hold of input.holds) wanted.set(holdKey(hold), hold);
    return this.db.transaction(async (tx) => {
      const open = await tx
        .select()
        .from(holdTable)
        .where(
          and(
            eq(holdTable.module, input.module),
            eq(holdTable.zohoRecordId, input.zohoRecordId),
            isNull(holdTable.closedAt),
          ),
        );
      const openKeys = new Set(open.map((row) => row.holdKey));
      const gone = open.filter((row) => !wanted.has(row.holdKey)).map((row) => row.id);
      if (gone.length > 0) {
        await tx
          .update(holdTable)
          .set({ closedAt: input.at, closedBy: input.closedBy })
          .where(inArray(holdTable.id, gone));
      }
      const still = open.filter((row) => wanted.has(row.holdKey)).map((row) => row.id);
      if (still.length > 0) {
        await tx.update(holdTable).set({ checkedAt: input.at }).where(inArray(holdTable.id, still));
      }
      const fresh = [...wanted.entries()].filter(([key]) => !openKeys.has(key));
      if (fresh.length > 0) {
        await tx
          .insert(holdTable)
          .values(
            fresh.map(([key, hold]) => ({
              module: input.module,
              zohoRecordId: input.zohoRecordId,
              holdKey: key,
              field: hold.field,
              reason: hold.reason,
              zohoValue: json(hold.zohoValue),
              laxValue: json(hold.laxValue),
              waitsFor: hold.waitsFor,
              message: hold.message,
              scopeRef: hold.waitsFor === "original_in_register" ? input.scopeRef : null,
              zohoModifiedAt: input.zohoModifiedAt,
              openedAt: input.at,
              checkedAt: input.at,
            })),
          )
          .onConflictDoNothing();
      }
      const now = await tx
        .select()
        .from(holdTable)
        .where(
          and(
            eq(holdTable.module, input.module),
            eq(holdTable.zohoRecordId, input.zohoRecordId),
            isNull(holdTable.closedAt),
          ),
        )
        .orderBy(asc(holdTable.openedAt), asc(holdTable.holdKey));
      return { opened: fresh.length, closed: gone.length, open: now.map(toOpenHold) };
    });
  }

  async openFor(module: ZohoCatalogueHoldModule, zohoRecordId: string) {
    const rows = await this.db
      .select()
      .from(holdTable)
      .where(
        and(
          eq(holdTable.module, module),
          eq(holdTable.zohoRecordId, zohoRecordId),
          isNull(holdTable.closedAt),
        ),
      )
      .orderBy(asc(holdTable.openedAt), asc(holdTable.holdKey));
    return rows.map(toOpenHold);
  }

  async recordsWaitingFor(input: {
    waitsFor: readonly HoldWaitsFor[];
    scopeRef?: string | null;
    afterRecordId?: string | null;
    limit: number;
  }) {
    if (input.waitsFor.length === 0) return [];
    const rows = await this.db
      .selectDistinct({ module: holdTable.module, zohoRecordId: holdTable.zohoRecordId })
      .from(holdTable)
      .where(
        and(
          isNull(holdTable.closedAt),
          inArray(holdTable.waitsFor, [...input.waitsFor]),
          input.scopeRef ? eq(holdTable.scopeRef, input.scopeRef) : undefined,
          input.afterRecordId ? gt(holdTable.zohoRecordId, input.afterRecordId) : undefined,
        ),
      )
      .orderBy(asc(holdTable.zohoRecordId), asc(holdTable.module))
      .limit(input.limit);
    return rows;
  }

  async openSummary() {
    const [row] = await this.db
      .select({ open: count(), oldest: min(holdTable.openedAt) })
      .from(holdTable)
      .where(isNull(holdTable.closedAt));
    return { open: Number(row?.open ?? 0), oldestOpenedAt: row?.oldest ?? null };
  }
}

/**
 * LAX's code registries (0413), append-only: entries are inserted with ON CONFLICT DO NOTHING and
 * never updated or deleted (the worker holds no UPDATE or DELETE grant on them).
 */
export class DrizzleCodeRegistryStore implements ICodeRegistryStore {
  constructor(private readonly db: Database) {}

  async read(): Promise<CodeRegistry> {
    const [artists, collections, makers] = await Promise.all([
      this.db
        .select({
          code: artistTable.code,
          zohoArtistId: artistTable.zohoArtistId,
          name: artistTable.name,
        })
        .from(artistTable)
        .orderBy(asc(artistTable.code)),
      this.db
        .select({
          artistCode: collectionTable.artistCode,
          code: collectionTable.code,
          name: collectionTable.name,
        })
        .from(collectionTable)
        .orderBy(asc(collectionTable.artistCode), asc(collectionTable.code)),
      this.db
        .select({ code: makerTable.code, name: makerTable.name })
        .from(makerTable)
        .orderBy(asc(makerTable.code)),
    ]);
    return { artists, collections, makers };
  }

  async hasEntries(): Promise<boolean> {
    const [row] = await this.db
      .execute<{ any: boolean }>(
        sql`SELECT (EXISTS (SELECT 1 FROM artwork_code_registry_artist)
          OR EXISTS (SELECT 1 FROM artwork_code_registry_collection)
          OR EXISTS (SELECT 1 FROM artwork_code_registry_maker)) AS any`,
      )
      .then((r) => r.rows as { any: boolean }[]);
    return row?.any === true;
  }

  async add(entries: CodeRegistry, actor: CodeRegistryActor, at: Date) {
    return this.db.transaction(async (tx) => {
      const artists =
        entries.artists.length === 0
          ? []
          : await tx
              .insert(artistTable)
              .values(entries.artists.map((e) => ({ ...e, addedBy: actor, addedAt: at })))
              .onConflictDoNothing()
              .returning({ code: artistTable.code });
      const collections =
        entries.collections.length === 0
          ? []
          : await tx
              .insert(collectionTable)
              .values(entries.collections.map((e) => ({ ...e, addedBy: actor, addedAt: at })))
              .onConflictDoNothing()
              .returning({ code: collectionTable.code });
      const makers =
        entries.makers.length === 0
          ? []
          : await tx
              .insert(makerTable)
              .values(entries.makers.map((e) => ({ ...e, addedBy: actor, addedAt: at })))
              .onConflictDoNothing()
              .returning({ code: makerTable.code });
      return {
        artists: artists.length,
        collections: collections.length,
        makers: makers.length,
      };
    });
  }
}
