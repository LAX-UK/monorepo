import {
  type ArtworkRegisterEntry,
  type BidItemDetails,
  type FieldConflict,
  type NewArtworkRegisterEntry,
  type RegisterConflictField,
  type RegisterField,
  StockCodeError,
  type StockCodeKind,
  type StockCodeSeries,
  type ZohoChange,
  type ZohoImageSource,
  assertSeries,
  bidDetailsForEvent,
  canAcceptZohoValue,
  imageKeysOf,
  isCatalogueField,
  nextStockCode,
  parseStockCode,
  planGallerySale,
  printCodeForOriginal,
  reconcileZohoChange,
  registerFieldValue,
  reopenGallerySale,
  restrictedMaterialClearanceRefusal,
  sameImageSources,
  transitionOffer,
} from "@auction/artwork-register-contracts";
import { LONDON_TIME_ZONE, calendarYear } from "@auction/datetime";
import type { Database } from "@auction/db";
import {
  artworkRegisterSoldAttention as attention,
  artworkRegisterConflict as conflict,
  domainEvent,
  artworkRegisterEvent as event,
  artworkRegister as register,
} from "@auction/db/schema";
import { and, asc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type {
  ApplyZohoChangeResult,
  CatalogueStatusLedger,
  ClearRestrictedMaterialInput,
  ClearRestrictedMaterialResult,
  ConflictCursor,
  CreateRegisterEntryResult,
  IArtworkDraftHistory,
  IArtworkImageStore,
  IArtworkLinkHistory,
  IArtworkMoveHistory,
  IArtworkRegisterRepository,
  ImageCheckCandidate,
  IssueRegisterEntry,
  IssueRegisterEntryResult,
  MoveOfferInput,
  MoveOfferResult,
  RecordCatalogueStatusConflictInput,
  RecordCatalogueStatusConflictResult,
  RecordCatalogueStatusWrittenInput,
  RecordCatalogueStatusWrittenResult,
  RecordGallerySaleInput,
  RecordGallerySaleResult,
  RecordLaxArtDraftCreatedInput,
  RecordMoveConfirmedInput,
  RecordOfferConflictInput,
  RecordStockCodeConflictInput,
  RecordZohoLinkInput,
  RegisterActor,
  RegisterConflict,
  RegisterEvent,
  RegisterEventType,
  ReopenGallerySaleInput,
  ReopenGallerySaleOutcome,
  ReplaceZohoImagesInput,
  ReplaceZohoImagesResult,
  ResolveConflictInput,
  ResolveConflictResult,
  RestrictedMaterialFromZohoInput,
  RestrictedMaterialFromZohoResult,
} from "../../interfaces/artwork-register.js";
import { columnsForZohoFields, toConflict, toEntry, toEvent } from "./artwork-register.mapper.js";
import { appendRegisterEvent } from "./register-event-writer.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** True when LAX issued the record's stock code (its `created` history entry says so). */
async function stockCodeIssuedByLax(
  executor: Pick<Database, "select">,
  registerId: string,
): Promise<boolean> {
  const [issued] = await executor
    .select({ id: event.id })
    .from(event)
    .where(
      and(
        eq(event.registerId, registerId),
        eq(event.type, "created"),
        sql`${event.payload}->>'issuedByLax' = 'true'`,
      ),
    )
    .limit(1);
  return issued !== undefined;
}

/**
 * Built over a connection pool, every write opens its own transaction. Built over an open
 * transaction (the register shares the product's database), each write becomes a savepoint inside
 * it, so the move commits or rolls back with the caller's change; the row lock, version check and
 * history/event writes are unchanged.
 */
export class DrizzleArtworkRegisterRepository
  implements
    IArtworkRegisterRepository,
    IArtworkMoveHistory,
    IArtworkDraftHistory,
    IArtworkLinkHistory,
    IArtworkImageStore
{
  constructor(private readonly db: Database) {}

  /** The same repository over the caller's open transaction. */
  withExecutor(executor: Database): DrizzleArtworkRegisterRepository {
    return new DrizzleArtworkRegisterRepository(executor);
  }

  async findById(id: string): Promise<ArtworkRegisterEntry | null> {
    return this.findOne(eq(register.id, id));
  }

  async findByZohoProductId(zohoProductId: string): Promise<ArtworkRegisterEntry | null> {
    return this.findOne(eq(register.zohoProductId, zohoProductId));
  }

  async findByStockCode(stockCode: string): Promise<ArtworkRegisterEntry | null> {
    return this.findOne(eq(register.stockCode, stockCode));
  }

  async highestStockNumber(series: StockCodeSeries): Promise<number | null> {
    return this.highestNumber(this.db, series);
  }

  async listEvents(registerId: string, limit: number): Promise<RegisterEvent[]> {
    const rows = await this.db
      .select()
      .from(event)
      .where(eq(event.registerId, registerId))
      .orderBy(asc(event.createdAt), asc(event.id))
      .limit(limit);
    return rows.map(toEvent);
  }

  async listOpenConflicts(limit: number, after?: ConflictCursor): Promise<RegisterConflict[]> {
    const rows = await this.db
      .select()
      .from(conflict)
      .where(
        and(
          eq(conflict.status, "open"),
          after
            ? or(
                gt(conflict.detectedAt, after.detectedAt),
                and(eq(conflict.detectedAt, after.detectedAt), gt(conflict.id, after.id)),
              )
            : undefined,
        ),
      )
      .orderBy(asc(conflict.detectedAt), asc(conflict.id))
      .limit(limit);
    return rows.map(toConflict);
  }

  async create(
    entry: NewArtworkRegisterEntry,
    actor: RegisterActor,
    now: Date,
  ): Promise<CreateRegisterEntryResult> {
    return this.db.transaction((tx) => this.insertEntry(tx, entry, actor, now));
  }

  async issue(
    kind: StockCodeKind,
    entry: IssueRegisterEntry,
    actor: RegisterActor,
    now: Date,
  ): Promise<IssueRegisterEntryResult> {
    const series = { kind, artist: entry.artist.code, second: entry.collectionCode };
    try {
      assertSeries(series);
    } catch (error) {
      if (error instanceof StockCodeError) {
        return { ok: false, reason: "invalid_code", message: error.message };
      }
      throw error;
    }
    return this.db.transaction(async (tx) => {
      await this.lockSeries(tx, series);
      let stockCode: string;
      try {
        stockCode = nextStockCode(
          { ...series, year: registrationYear(now) },
          await this.highestNumber(tx, series),
        );
      } catch (error) {
        if (error instanceof StockCodeError) {
          return { ok: false, reason: "numbers_exhausted", message: error.message } as const;
        }
        throw error;
      }
      const { collectionCode: _collection, ...rest } = entry;
      return this.insertIssued(
        tx,
        { ...rest, stockCode, kind, sourceOriginalId: null },
        actor,
        now,
      );
    });
  }

  async issuePrintGroup(
    originalId: string,
    entry: Omit<IssueRegisterEntry, "collectionCode" | "artist">,
    actor: RegisterActor,
    now: Date,
  ): Promise<IssueRegisterEntryResult> {
    return this.db.transaction(async (tx) => {
      const [original] = await tx
        .select()
        .from(register)
        .where(eq(register.id, originalId))
        .for("share");
      if (!original || original.kind !== "original") {
        return {
          ok: false,
          reason: "original_not_found",
          message: "The original this print group is made from was not found",
        } as const;
      }
      const stockCode = printCodeForOriginal(original.stockCode);
      const [holder] = await tx
        .select({ id: register.id, sourceOriginalId: register.sourceOriginalId })
        .from(register)
        .where(eq(register.stockCode, stockCode))
        .limit(1);
      if (holder) {
        const sameOriginal = holder.sourceOriginalId === originalId;
        return {
          ok: false,
          reason: sameOriginal ? "print_group_exists" : "print_code_taken_by_other_original",
          message: sameOriginal
            ? `${stockCode} already exists for this original`
            : `${stockCode} already belongs to a print of a different original`,
        } as const;
      }
      return this.insertIssued(
        tx,
        {
          ...entry,
          artist: {
            zohoArtistId: original.artistZohoId,
            name: original.artistName,
            code: original.artistCode,
          },
          stockCode,
          kind: "print",
          sourceOriginalId: originalId,
        },
        actor,
        now,
      );
    });
  }

  private async insertIssued(
    tx: Tx,
    entry: NewArtworkRegisterEntry,
    actor: RegisterActor,
    now: Date,
  ): Promise<IssueRegisterEntryResult> {
    const result = await this.insertEntry(tx, entry, actor, now, { issuedByLax: true });
    if (result.ok) return result;
    const duplicateProduct = result.reason === "duplicate_zoho_product";
    return {
      ok: false,
      reason: duplicateProduct ? "duplicate_zoho_product" : "invalid_code",
      message: duplicateProduct
        ? "This Zoho Product is already in the register"
        : `${entry.stockCode} could not be issued`,
    };
  }

  /** Serialises issuing for one kind, artist and collection until the transaction ends. */
  private async lockSeries(tx: Tx, series: StockCodeSeries): Promise<void> {
    const key = `stock-code:${series.kind}:${series.artist}:${series.second}`;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
  }

  private async highestNumber(
    executor: Pick<Database, "execute">,
    series: StockCodeSeries,
  ): Promise<number | null> {
    for (const part of [series.artist, series.second]) {
      if (!/^[A-Z0-9]{1,6}$/.test(part)) return null;
    }
    const segment = { original: "ORI", print: "(PRT|PRI)", object: "OBJ" }[series.kind];
    const pattern = `^LAX-${segment}-${series.artist}-${series.second}-[0-9]{2}-[0-9]{4}$`;
    const result = await executor.execute(
      sql`SELECT max(substring(stock_code from '[0-9]{4}$')::int) AS highest
          FROM artwork_register WHERE stock_code ~ ${pattern}`,
    );
    const highest = (result.rows[0] as { highest: number | null } | undefined)?.highest;
    return highest === null || highest === undefined ? null : Number(highest);
  }

  private async insertEntry(
    tx: Tx,
    entry: NewArtworkRegisterEntry,
    actor: RegisterActor,
    now: Date,
    options: { issuedByLax?: boolean } = {},
  ): Promise<CreateRegisterEntryResult> {
    if (!(await this.sourceOriginalIsValid(tx, entry))) {
      return { ok: false, reason: "source_original_invalid" };
    }
    const [row] = await tx
      .insert(register)
      .values({
        zohoProductId: entry.zohoProductId,
        stockCode: entry.stockCode,
        kind: entry.kind,
        sourceOriginalId: entry.sourceOriginalId,
        title: entry.title,
        artistZohoId: entry.artist.zohoArtistId,
        artistName: entry.artist.name,
        artistCode: entry.artist.code,
        medium: entry.medium,
        dimensions: entry.dimensions,
        year: entry.year,
        imageRefs: entry.imageRefs,
        catalogueStatus: entry.catalogueStatus,
        zohoPrice: entry.zohoPrice ?? null,
        zohoModifiedAt: entry.zohoModifiedAt ?? null,
        ...(entry.kind === "object" && entry.bidItem
          ? {
              itemType: entry.bidItem.itemType,
              categoryDetails: entry.bidItem.details,
              proposedConsignor: entry.bidItem.proposedConsignor,
              restrictedMaterial: entry.bidItem.restrictedMaterial,
            }
          : {}),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      const [byProduct] = await tx
        .select({ id: register.id })
        .from(register)
        .where(eq(register.zohoProductId, entry.zohoProductId))
        .limit(1);
      return {
        ok: false,
        reason: byProduct ? "duplicate_zoho_product" : "duplicate_stock_code",
      };
    }
    await this.record(tx, row.id, "created", actor, now, {
      stockCode: row.stockCode,
      zohoProductId: row.zohoProductId,
      // The code was issued by LAX (`issue`, `issuePrintGroup`): never replaced by Zoho's (10.2).
      ...(options.issuedByLax ? { issuedByLax: true } : {}),
    });
    // A code that came from Zoho is already there; only one LAX issued needs sending.
    if (actor !== "zoho") {
      await this.publish(tx, row.id, "artwork_register.stock_code_assigned", {
        schemaVersion: 1,
        registerId: row.id,
        zohoProductId: row.zohoProductId,
        stockCode: row.stockCode,
      });
    }
    return { ok: true, entry: toEntry(row) };
  }

  async applyZohoChange(change: ZohoChange, now: Date): Promise<ApplyZohoChangeResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.zohoProductId, change.zohoProductId))
        .for("update");
      if (!locked) return { status: "not_found" };

      const current = toEntry(locked);
      const result = reconcileZohoChange(current, change);
      if (result.stale) return { status: "stale", entry: current };

      const applied = Object.keys(result.apply) as RegisterField[];
      // A restricted-material clearance is for the value it cleared: a new Zoho value drops it.
      const lapsed =
        "restrictedMaterial" in result.apply &&
        locked.restrictedMaterialCleared !== null &&
        result.apply.restrictedMaterial !== locked.restrictedMaterialCleared;
      const [row] = await tx
        .update(register)
        .set({
          ...columnsForZohoFields(result.apply),
          ...(lapsed
            ? {
                restrictedMaterialCleared: null,
                restrictedMaterialClearedBy: null,
                restrictedMaterialClearedAt: null,
              }
            : {}),
          zohoModifiedAt: change.modifiedAt,
          updatedAt: now,
          version: applied.length > 0 ? sql`${register.version} + 1` : register.version,
        })
        .where(eq(register.id, locked.id))
        .returning();
      if (!row) return { status: "not_found" };

      if (applied.length > 0) {
        await this.record(tx, row.id, "zoho_change_applied", "zoho", now, {
          fields: Object.fromEntries(
            applied.map((field) => [
              field,
              { to: (result.apply as Record<string, unknown>)[field] },
            ]),
          ),
          zohoModifiedAt: change.modifiedAt.toISOString(),
        });
      }
      if (lapsed) {
        await this.record(tx, row.id, "restricted_material_clearance_lapsed", "zoho", now, {
          cleared: locked.restrictedMaterialCleared,
          clearedBy: locked.restrictedMaterialClearedBy,
          zohoValue: result.apply.restrictedMaterial ?? null,
        });
      }
      await this.publishCatalogueChange(tx, current, applied, result.apply);
      for (const found of result.conflicts) {
        await this.recordConflict(tx, row.id, found, change.modifiedAt, now);
      }
      return { status: "applied", entry: toEntry(row), applied, conflicts: result.conflicts };
    });
  }

  async clearRestrictedMaterial(
    input: ClearRestrictedMaterialInput,
  ): Promise<ClearRestrictedMaterialResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return { ok: false, reason: "not_found" };
      const entry = toEntry(locked);
      const refusal = restrictedMaterialClearanceRefusal(entry.bidItem ?? null, input.expected);
      if (refusal) return { ok: false, reason: refusal };
      const [row] = await tx
        .update(register)
        .set({
          restrictedMaterialCleared: input.expected,
          restrictedMaterialClearedBy: input.actor,
          restrictedMaterialClearedAt: input.now,
          updatedAt: input.now,
          version: sql`${register.version} + 1`,
        })
        .where(eq(register.id, locked.id))
        .returning();
      if (!row) return { ok: false, reason: "not_found" };
      await this.record(tx, row.id, "restricted_material_cleared", input.actor, input.now, {
        material: input.expected,
        reason: input.reason,
      });
      return { ok: true, entry: toEntry(row) };
    });
  }

  async applyRestrictedMaterialFromZoho(
    input: RestrictedMaterialFromZohoInput,
    now: Date,
  ): Promise<RestrictedMaterialFromZohoResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.zohoProductId, input.zohoProductId))
        .for("update");
      if (!locked) return { status: "not_found" };
      if (locked.kind !== "object") return { status: "not_a_bid_item" };
      if (locked.zohoModifiedAt && locked.zohoModifiedAt.getTime() > input.modifiedAt.getTime()) {
        return { status: "stale" };
      }
      const value = input.value?.trim() || null;
      if (value === locked.restrictedMaterial) return { status: "unchanged" };
      const lapsed =
        locked.restrictedMaterialCleared !== null && locked.restrictedMaterialCleared !== value;
      const [row] = await tx
        .update(register)
        .set({
          restrictedMaterial: value,
          ...(lapsed
            ? {
                restrictedMaterialCleared: null,
                restrictedMaterialClearedBy: null,
                restrictedMaterialClearedAt: null,
              }
            : {}),
          updatedAt: now,
          version: sql`${register.version} + 1`,
        })
        .where(eq(register.id, locked.id))
        .returning();
      if (!row) return { status: "not_found" };
      await this.record(tx, row.id, "zoho_change_applied", "zoho", now, {
        fields: { restrictedMaterial: { from: locked.restrictedMaterial, to: value } },
        zohoModifiedAt: input.modifiedAt.toISOString(),
        whileHeld: true,
      });
      if (lapsed) {
        await this.record(tx, row.id, "restricted_material_clearance_lapsed", "zoho", now, {
          cleared: locked.restrictedMaterialCleared,
          clearedBy: locked.restrictedMaterialClearedBy,
          zohoValue: value,
        });
      }
      return { status: "applied", entry: toEntry(row), clearanceLapsed: lapsed };
    });
  }

  async moveOffer(input: MoveOfferInput): Promise<MoveOfferResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return { ok: false, reason: "not_found" };
      if (locked.version !== input.expectedVersion)
        return { ok: false, reason: "version_conflict" };

      const from = toEntry(locked).offer;
      const move = transitionOffer(from.state, input.to, input.ref);
      if (!move.ok) return { ok: false, reason: move.reason };

      const [row] = await tx
        .update(register)
        .set({
          offerState: move.state,
          offerRefKind: move.ref?.kind ?? null,
          offerRefId: move.ref?.id ?? null,
          updatedAt: input.now,
          version: sql`${register.version} + 1`,
        })
        .where(and(eq(register.id, locked.id), eq(register.version, input.expectedVersion)))
        .returning();
      if (!row) return { ok: false, reason: "version_conflict" };

      await this.record(tx, row.id, "offer_moved", input.actor, input.now, {
        from,
        to: { state: move.state, ref: move.ref },
      });
      if (from.state !== move.state) {
        await this.publish(tx, row.id, "artwork_register.offer_changed", {
          schemaVersion: 1,
          registerId: row.id,
          zohoProductId: row.zohoProductId,
          stockCode: row.stockCode,
          fromState: from.state,
          toState: move.state,
        });
      }
      return { ok: true, entry: toEntry(row) };
    });
  }

  async recordGallerySale(input: RecordGallerySaleInput): Promise<RecordGallerySaleResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return { status: "not_found" };
      // Decided again under the row lock, from what the register holds now, so two passes that
      // both saw Zoho's Sold record it once.
      const entry = toEntry(locked);
      const plan = planGallerySale(entry);
      if (plan.action !== "record") return { status: "unchanged", entry, plan };

      const ref = { kind: "gallery_sale" as const, id: locked.zohoProductId };
      const [row] = await tx
        .update(register)
        .set({
          offerState: "sold",
          offerRefKind: ref.kind,
          offerRefId: ref.id,
          updatedAt: input.now,
          version: sql`${register.version} + 1`,
        })
        .where(and(eq(register.id, locked.id), eq(register.version, locked.version)))
        .returning();
      if (!row) return { status: "unchanged", entry, plan: { action: "none" } };

      await this.record(tx, row.id, "gallery_sale_recorded", "zoho", input.now, {
        from: entry.offer,
        to: { state: "sold", ref },
        zohoStatus: entry.catalogueStatus,
        zohoModifiedAt: entry.zohoModifiedAt?.toISOString() ?? null,
        ...(plan.laxArtListingId ? { laxArtListingId: plan.laxArtListingId } : {}),
      });
      if (plan.from === "lax_art") {
        await this.reraiseOverriddenAttention(tx, entry, plan.laxArtListingId, input.now);
      }
      await this.publish(tx, row.id, "artwork_register.offer_changed", {
        schemaVersion: 1,
        registerId: row.id,
        zohoProductId: row.zohoProductId,
        stockCode: row.stockCode,
        fromState: entry.offer.state,
        toState: "sold",
      });
      return {
        status: "recorded",
        entry: toEntry(row),
        from: plan.from,
        laxArtListingId: plan.laxArtListingId,
      };
    });
  }

  /**
   * Zoho says Sold again for a work staff earlier said was not sold ("It is not sold"). Zoho wins:
   * the overridden item is closed as replaced and a fresh open one is raised in the same
   * transaction as the sale, so staff see it in Needs decision and close it with Dealt with.
   * Nothing happens when there is no overridden item, or an open one already exists.
   */
  private async reraiseOverriddenAttention(
    tx: Tx,
    entry: ArtworkRegisterEntry,
    laxArtListingId: string | null,
    now: Date,
  ): Promise<void> {
    const live = await tx
      .select()
      .from(attention)
      .where(
        and(eq(attention.registerId, entry.id), inArray(attention.status, ["open", "overridden"])),
      )
      .for("update");
    if (live.some((item) => item.status === "open")) return;
    const overridden = live.filter((item) => item.status === "overridden");
    if (overridden.length === 0) return;
    for (const item of overridden) {
      await tx
        .update(attention)
        .set({ status: "resolved", resolution: "replaced", resolvedBy: "zoho", resolvedAt: now })
        .where(and(eq(attention.id, item.id), eq(attention.status, "overridden")));
      await this.record(tx, entry.id, "sold_while_live_resolved", "zoho", now, {
        attentionId: item.id,
        status: item.zohoStatus,
        resolution: "replaced",
      });
    }
    const markedAt = entry.zohoModifiedAt ?? now;
    const [raised] = await tx
      .insert(attention)
      .values({
        registerId: entry.id,
        zohoProductId: entry.zohoProductId,
        zohoStatus: "Sold",
        place: "lax_art",
        placeRefId: laxArtListingId,
        markedAt,
        raisedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: attention.id });
    if (!raised) return;
    await this.record(tx, entry.id, "sold_while_live_raised", "zoho", now, {
      attentionId: raised.id,
      status: "Sold",
      place: "lax_art",
      placeRefId: laxArtListingId,
      markedAt: markedAt.toISOString(),
    });
  }

  async reopenGallerySale(input: ReopenGallerySaleInput): Promise<ReopenGallerySaleOutcome> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return { ok: false, refusal: "not_found" };
      if (input.expectedVersion !== undefined && locked.version !== input.expectedVersion) {
        return { ok: false, refusal: "version_conflict" };
      }
      const entry = toEntry(locked);
      const reopened = reopenGallerySale(entry, input.reason);
      if (!reopened.ok) return reopened;

      const [row] = await tx
        .update(register)
        .set({
          offerState: reopened.state,
          offerRefKind: null,
          offerRefId: null,
          updatedAt: input.now,
          version: sql`${register.version} + 1`,
        })
        .where(and(eq(register.id, locked.id), eq(register.version, locked.version)))
        .returning();
      if (!row) return { ok: false, refusal: "version_conflict" };

      await this.record(tx, row.id, "gallery_sale_reopened", input.actor, input.now, {
        from: entry.offer,
        to: { state: reopened.state, ref: null },
        reason: reopened.reason,
        zohoStatus: entry.catalogueStatus,
      });
      await this.publish(tx, row.id, "artwork_register.offer_changed", {
        schemaVersion: 1,
        registerId: row.id,
        zohoProductId: row.zohoProductId,
        stockCode: row.stockCode,
        fromState: "sold",
        toState: reopened.state,
      });
      return { ok: true, entry: toEntry(row), reason: reopened.reason };
    });
  }

  async listGallerySaleCandidates(limit: number, afterId?: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: register.id })
      .from(register)
      .where(
        and(
          inArray(register.kind, ["original", "object"]),
          sql`lower(btrim(${register.catalogueStatus})) = 'sold'`,
          inArray(register.offerState, ["held", "withdrawn", "lax_art"]),
          afterId ? gt(register.id, afterId) : undefined,
        ),
      )
      .orderBy(asc(register.id))
      .limit(limit);
    return rows.map((row) => row.id);
  }

  async resolveConflict(input: ResolveConflictInput): Promise<ResolveConflictResult> {
    return this.db.transaction(async (tx) => {
      const [open] = await tx
        .select()
        .from(conflict)
        .where(eq(conflict.id, input.conflictId))
        .for("update");
      if (!open) return { ok: false, reason: "not_found" };
      if (open.status !== "open") return { ok: false, reason: "already_resolved" };

      let applied: { field: string; from: string; to: string } | null = null;
      if (input.resolution === "accepted_zoho") {
        if (open.field === "catalogueStatus" || !canAcceptZohoValue(open.field))
          return { ok: false, reason: "cannot_accept_field" };
        // "Accept Zoho's" stays only for a legacy code that came from Zoho; one LAX issued is
        // never replaced (design 10.2).
        if (await stockCodeIssuedByLax(tx, open.registerId)) {
          return { ok: false, reason: "code_issued_by_lax" };
        }
        const taken = await this.applyZohoStockCode(tx, open, input.now);
        if (!taken.ok) return taken;
        applied = taken.applied;
      }

      const [row] = await tx
        .update(conflict)
        .set({
          status: "resolved",
          resolution: input.resolution,
          resolvedBy: input.resolvedBy,
          resolvedAt: input.now,
        })
        .where(eq(conflict.id, open.id))
        .returning();
      if (!row) return { ok: false, reason: "already_resolved" };
      await this.record(tx, row.registerId, "conflict_resolved", input.resolvedBy, input.now, {
        conflictId: row.id,
        field: row.field,
        resolution: input.resolution,
        ...(applied ? { applied } : {}),
      });
      return { ok: true, conflict: toConflict(row) };
    });
  }

  async recordOfferConflict(input: RecordOfferConflictInput): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: register.id })
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return false;
      const laxValue = { state: input.state, lotId: input.lotId };
      // The ATG poll repeats the result every tick. Only one offerState item can be open per
      // artwork (staff already have one to look at), and a situation staff have settled (this lot,
      // the register in this state) is not raised again by the next poll.
      const [seen] = await tx
        .select({ id: conflict.id })
        .from(conflict)
        .where(
          and(
            eq(conflict.registerId, input.registerId),
            eq(conflict.field, "offerState"),
            or(
              eq(conflict.status, "open"),
              sql`${conflict.laxValue} @> ${JSON.stringify(laxValue)}::jsonb`,
            ),
          ),
        )
        .limit(1);
      if (seen) return false;
      await tx.insert(conflict).values({
        registerId: input.registerId,
        field: "offerState",
        zohoValue: input.message,
        laxValue,
        zohoModifiedAt: input.now,
        detectedAt: input.now,
      });
      await this.record(tx, input.registerId, "conflict_recorded", "system", input.now, {
        field: "offerState",
        message: input.message,
        ...laxValue,
      });
      return true;
    });
  }

  async recordCatalogueStatusWritten(
    input: RecordCatalogueStatusWrittenInput,
  ): Promise<RecordCatalogueStatusWrittenResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return { status: "not_found" };
      await this.closeStatusConflict(tx, locked.id, input.now, "lax_wrote_status");
      if (locked.catalogueStatus === input.status) {
        if (locked.catalogueStatusWritten !== input.status) {
          await tx
            .update(register)
            .set({ catalogueStatusWritten: input.status })
            .where(eq(register.id, locked.id));
        }
        return { status: "unchanged" };
      }
      // The version stays put: this is a copy of what Zoho now shows, not a change to LAX's record.
      await tx
        .update(register)
        .set({
          catalogueStatus: input.status,
          catalogueStatusWritten: input.status,
          updatedAt: input.now,
        })
        .where(eq(register.id, locked.id));
      await this.record(tx, locked.id, "zoho_writeback_recorded", "system", input.now, {
        field: "catalogueStatus",
        from: locked.catalogueStatus,
        to: input.status,
      });
      return { status: "recorded" };
    });
  }

  async closeCatalogueStatusConflict(input: {
    registerId: string;
    now: Date;
  }): Promise<{ closed: boolean }> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: register.id })
        .from(register)
        .where(eq(register.id, input.registerId))
        .for("update");
      if (!locked) return { closed: false };
      return {
        closed: await this.closeStatusConflict(tx, locked.id, input.now, "zoho_matched_lax"),
      };
    });
  }

  async findCatalogueStatusLedgers(
    registerIds: readonly string[],
  ): Promise<Map<string, CatalogueStatusLedger>> {
    const ledgers = new Map<string, CatalogueStatusLedger>();
    if (registerIds.length === 0) return ledgers;
    const [rows, open] = await Promise.all([
      this.db
        .select({ id: register.id, written: register.catalogueStatusWritten })
        .from(register)
        .where(inArray(register.id, [...registerIds])),
      this.db
        .select({ registerId: conflict.registerId })
        .from(conflict)
        .where(
          and(
            inArray(conflict.registerId, [...registerIds]),
            eq(conflict.field, "catalogueStatus"),
            eq(conflict.status, "open"),
          ),
        ),
    ]);
    const withConflict = new Set(open.map((row) => row.registerId));
    for (const row of rows) {
      ledgers.set(row.id, { written: row.written, conflictOpen: withConflict.has(row.id) });
    }
    return ledgers;
  }

  async recordCatalogueStatusConflict(
    input: RecordCatalogueStatusConflictInput,
  ): Promise<RecordCatalogueStatusConflictResult> {
    return this.raiseConflict(
      input.registerId,
      { field: "catalogueStatus", zohoValue: input.zohoStatus, laxValue: input.laxStatus },
      input.zohoModifiedAt,
      input.now,
      input.cause ? { cause: input.cause } : {},
    );
  }

  async recordStockCodeConflict(
    input: RecordStockCodeConflictInput,
  ): Promise<RecordCatalogueStatusConflictResult> {
    return this.raiseConflict(
      input.registerId,
      { field: "stockCode", zohoValue: input.zohoStockCode, laxValue: input.laxStockCode },
      input.zohoModifiedAt,
      input.now,
    );
  }

  /** Raises a conflict under the record's lock, unless an open one already holds both values. */
  private async raiseConflict(
    registerId: string,
    found: Omit<FieldConflict, "field"> & { field: RegisterConflictField },
    zohoModifiedAt: Date,
    now: Date,
    extra: Record<string, string> = {},
  ): Promise<RecordCatalogueStatusConflictResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: register.id })
        .from(register)
        .where(eq(register.id, registerId))
        .for("update");
      if (!locked) return { status: "not_found" };
      const [open] = await tx
        .select()
        .from(conflict)
        .where(
          and(
            eq(conflict.registerId, locked.id),
            eq(conflict.field, found.field),
            eq(conflict.status, "open"),
          ),
        )
        .limit(1);
      if (open && open.zohoValue === found.zohoValue && open.laxValue === found.laxValue) {
        return { status: "unchanged" };
      }
      await this.recordConflict(tx, locked.id, found, zohoModifiedAt, now, extra);
      return { status: "recorded" };
    });
  }

  /** LAX and Zoho agree again, so an open Status conflict has nothing left to decide. */
  private async closeStatusConflict(
    tx: Tx,
    registerId: string,
    now: Date,
    reason: "lax_wrote_status" | "zoho_matched_lax",
  ): Promise<boolean> {
    const [closed] = await tx
      .update(conflict)
      .set({ status: "resolved", resolution: "kept_lax", resolvedBy: "system", resolvedAt: now })
      .where(
        and(
          eq(conflict.registerId, registerId),
          eq(conflict.field, "catalogueStatus"),
          eq(conflict.status, "open"),
        ),
      )
      .returning();
    if (!closed) return false;
    // The resolution column stays "kept_lax" (its check allows no other value); the reason says how.
    await this.record(tx, registerId, "conflict_resolved", "system", now, {
      conflictId: closed.id,
      field: closed.field,
      resolution: "kept_lax",
      reason,
    });
    return true;
  }

  /** Puts Zoho's stock code on the artwork, if it is valid for it and free. */
  private async applyZohoStockCode(
    tx: Tx,
    open: typeof conflict.$inferSelect,
    now: Date,
  ): Promise<
    | { ok: true; applied: { field: string; from: string; to: string } }
    | { ok: false; reason: "invalid_stock_code" | "stock_code_taken" }
  > {
    const code = typeof open.zohoValue === "string" ? open.zohoValue : null;
    const parts = code ? parseStockCode(code) : null;
    const [entry] = await tx
      .select()
      .from(register)
      .where(eq(register.id, open.registerId))
      .for("update");
    if (!code || !parts || !entry || parts.kind !== entry.kind) {
      return { ok: false, reason: "invalid_stock_code" };
    }
    if (code === entry.stockCode)
      return { ok: true, applied: { field: "stockCode", from: code, to: code } };
    const [holder] = await tx
      .select({ id: register.id })
      .from(register)
      .where(eq(register.stockCode, code))
      .limit(1);
    if (holder) return { ok: false, reason: "stock_code_taken" };
    await tx
      .update(register)
      .set({ stockCode: code, updatedAt: now, version: sql`${register.version} + 1` })
      .where(eq(register.id, entry.id));
    return { ok: true, applied: { field: "stockCode", from: entry.stockCode, to: code } };
  }

  async recordMoveConfirmed(
    input: RecordMoveConfirmedInput,
  ): Promise<{ status: "not_found" | "recorded" | "already_recorded" }> {
    return this.db.transaction(async (tx) => {
      // The register row is locked, so two requests for the same lot cannot both record it.
      const [found] = await tx
        .select({ id: register.id })
        .from(register)
        .where(eq(register.id, input.registerId))
        .limit(1)
        .for("update");
      if (!found) return { status: "not_found" };
      const { lotId, direction } = input.record;
      if (lotId && (await this.moveAlreadyRecorded(tx, found.id, direction, lotId))) {
        return { status: "already_recorded" };
      }
      await this.record(tx, found.id, "move_confirmed", input.actor, input.now, {
        ...input.record,
      });
      return { status: "recorded" };
    });
  }

  async isStockCodeIssuedByLax(registerId: string): Promise<boolean> {
    return stockCodeIssuedByLax(this.db, registerId);
  }

  private async moveAlreadyRecorded(
    tx: Tx,
    registerId: string,
    direction: string,
    lotId: string,
  ): Promise<boolean> {
    const [existing] = await tx
      .select({ id: event.id })
      .from(event)
      .where(
        and(
          eq(event.registerId, registerId),
          eq(event.type, "move_confirmed"),
          sql`${event.payload}->>'direction' = ${direction}`,
          sql`${event.payload}->>'lotId' = ${lotId}`,
        ),
      )
      .limit(1);
    return existing !== undefined;
  }

  async recordLaxArtDraftCreated(input: RecordLaxArtDraftCreatedInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.record(tx, input.registerId, "lax_art_draft_created", input.actor, input.now, {
        artworkId: input.artworkId,
        ...(input.consignorAgreement ? { consignorAgreement: input.consignorAgreement } : {}),
      });
    });
  }

  async recordZohoLinked(input: RecordZohoLinkInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.record(tx, input.registerId, "zoho_link_linked", input.actor, input.now, {
        artworkId: input.artworkId,
        ...input.detail,
      });
    });
  }

  async recordZohoUnlinked(input: RecordZohoLinkInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.record(tx, input.registerId, "zoho_link_unlinked", input.actor, input.now, {
        artworkId: input.artworkId,
        ...input.detail,
      });
    });
  }

  async findImageSources(zohoProductId: string): Promise<ZohoImageSource[] | null> {
    const [row] = await this.db
      .select({ sources: register.imageSources })
      .from(register)
      .where(eq(register.zohoProductId, zohoProductId))
      .limit(1);
    return row ? row.sources : null;
  }

  async replaceZohoImages(input: ReplaceZohoImagesInput): Promise<ReplaceZohoImagesResult> {
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(register)
        .where(eq(register.zohoProductId, input.zohoProductId))
        .for("update");
      if (!locked) return { status: "not_found" };

      const sources = [...input.sources];
      const refs = imageKeysOf(sources);
      if (sameImageSources(locked.imageSources, sources) && sameKeys(locked.imageRefs, refs)) {
        await tx
          .update(register)
          .set({ imagesCheckedAt: input.now })
          .where(eq(register.id, locked.id));
        return { status: "unchanged" };
      }

      const [row] = await tx
        .update(register)
        .set({
          imageSources: sources,
          imageRefs: refs,
          imagesCheckedAt: input.now,
          updatedAt: input.now,
          version: sql`${register.version} + 1`,
        })
        .where(eq(register.id, locked.id))
        .returning();
      if (!row) return { status: "not_found" };
      await this.record(tx, row.id, "zoho_change_applied", "zoho", input.now, {
        fields: { imageRefs: { from: locked.imageRefs, to: refs } },
      });
      if (!sameKeys(locked.imageRefs, refs)) {
        await this.publishCatalogueChange(tx, toEntry(locked), ["imageRefs"], { imageRefs: refs });
      }
      return { status: "replaced", entry: toEntry(row) };
    });
  }

  async listImageCheckCandidates(before: Date, limit: number): Promise<ImageCheckCandidate[]> {
    const rows = await this.db
      .select({ zohoProductId: register.zohoProductId, sources: register.imageSources })
      .from(register)
      .where(
        and(
          inArray(register.kind, ["original", "object"]),
          or(isNull(register.imagesCheckedAt), lt(register.imagesCheckedAt, before)),
        ),
      )
      .orderBy(sql`${register.imagesCheckedAt} NULLS FIRST`, asc(register.id))
      .limit(limit);
    return rows.map((row) => ({ zohoProductId: row.zohoProductId, sources: row.sources }));
  }

  private async findOne(where: ReturnType<typeof eq>): Promise<ArtworkRegisterEntry | null> {
    const [row] = await this.db.select().from(register).where(where).limit(1);
    return row ? toEntry(row) : null;
  }

  /** A print needs an original in the register to come from; an original has no source. */
  private async sourceOriginalIsValid(tx: Tx, entry: NewArtworkRegisterEntry): Promise<boolean> {
    if (entry.sourceOriginalId === null) return true;
    if (entry.kind !== "print") return false;
    const [source] = await tx
      .select({ kind: register.kind })
      .from(register)
      .where(eq(register.id, entry.sourceOriginalId))
      .limit(1);
    return source?.kind === "original";
  }

  private async recordConflict(
    tx: Tx,
    registerId: string,
    found: Omit<FieldConflict, "field"> & { field: RegisterConflictField },
    zohoModifiedAt: Date,
    now: Date,
    /** Extra facts for the history event only, such as who made the change in Zoho. */
    extra: Record<string, string> = {},
  ): Promise<void> {
    await tx
      .insert(conflict)
      .values({
        registerId,
        field: found.field,
        zohoValue: found.zohoValue,
        laxValue: found.laxValue,
        zohoModifiedAt,
        detectedAt: now,
      })
      .onConflictDoUpdate({
        target: [conflict.registerId, conflict.field],
        targetWhere: eq(conflict.status, "open"),
        set: {
          zohoValue: found.zohoValue,
          laxValue: found.laxValue,
          zohoModifiedAt,
        },
      });
    await this.record(tx, registerId, "conflict_recorded", "zoho", now, {
      field: found.field,
      zohoValue: found.zohoValue,
      laxValue: found.laxValue,
      ...extra,
    });
  }

  /**
   * Announces a change to the fields lax.art listings and Bid lots copy, in the transaction that
   * made it: the event exists exactly when the change does, and only when one of those fields
   * really changed (a repeated or stale notice applies nothing, so it announces nothing). Carries
   * the register id and the before and after of the changed fields, never anything personal.
   */
  private async publishCatalogueChange(
    tx: Tx,
    before: ArtworkRegisterEntry,
    applied: readonly RegisterField[],
    values: Partial<Record<RegisterField, unknown>>,
  ): Promise<void> {
    const changed = applied.filter(isCatalogueField);
    if (changed.length === 0) return;
    await this.publish(tx, before.id, "artwork_register.catalogue_changed", {
      schemaVersion: 1,
      registerId: before.id,
      zohoProductId: before.zohoProductId,
      stockCode: before.stockCode,
      fields: changed,
      changes: Object.fromEntries(
        changed.map((field) => [
          field,
          field === "bidDetails"
            ? {
                // No serial number or provenance text in a domain event (review nit 13).
                from: bidDetailsForEvent(
                  registerFieldValue(before, field) as BidItemDetails | null,
                ),
                to: bidDetailsForEvent(values[field] as BidItemDetails | null),
              }
            : { from: registerFieldValue(before, field), to: values[field] },
        ]),
      ),
    });
  }

  /** Appends a domain event in the caller's transaction, so it exists exactly when the change does. */
  private async publish(
    tx: Tx,
    registerId: string,
    eventType:
      | "artwork_register.offer_changed"
      | "artwork_register.stock_code_assigned"
      | "artwork_register.catalogue_changed",
    payload: Record<string, unknown>,
  ): Promise<void> {
    await tx.insert(domainEvent).values({
      aggregateType: "artwork_register",
      aggregateId: registerId,
      eventType,
      producer: "packages/db",
      payload,
      schemaVersion: 1,
    });
  }

  private async record(
    tx: Tx,
    registerId: string,
    type: RegisterEventType,
    actor: RegisterActor,
    now: Date,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await appendRegisterEvent(tx, { registerId, type, actor, now, payload });
  }
}

/** The two-digit registration year, in London time. */
function registrationYear(now: Date): number {
  return calendarYear(now, LONDON_TIME_ZONE) % 100;
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, i) => key === b[i]);
}
