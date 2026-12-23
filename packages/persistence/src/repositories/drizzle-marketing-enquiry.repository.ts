import type { Database } from "@auction/db";
import {
  lot,
  marketingEnquiry,
  marketingEnquiryAttachment,
  marketingEnquiryLot,
  privateSaleEnquiryDetail,
  uploadObject,
} from "@auction/db/schema";
import {
  ENQUIRY_STATUSES,
  OPEN_ENQUIRY_STATUSES,
  PRIVATE_SALE_ENQUIRY_INTENTS,
  enquiryViewCriteria,
} from "@auction/domain";
import type { EnquiryStatus, LotEnquiryLiveState } from "@auction/domain";
import {
  type SQL,
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type {
  EnquiryAttachmentFile,
  EnquiryListFilter,
  EnquiryStatusCounts,
  IMarketingEnquiryRepository,
  MarketingEnquiryChange,
  MarketingEnquiryDetailRecord,
  MarketingEnquiryListRecord,
  MarketingEnquiryLotRecord,
  MarketingEnquiryRecord,
  MarketingEnquiryStatus,
  NewMarketingEnquiry,
  PrivateSaleEnquiryDetail,
} from "../interfaces/marketing-enquiry.repository.js";
import { containsPattern } from "../lib/like-pattern.js";

const REFERENCE_PATTERN = /^E-\d{4,}$/;

function toRecord(row: typeof marketingEnquiry.$inferSelect): MarketingEnquiryRecord {
  return {
    id: row.id,
    reference: row.reference,
    intent: row.intent as MarketingEnquiryRecord["intent"],
    topic: row.topic,
    name: row.name,
    email: row.email,
    phone: row.phone,
    message: row.message,
    sourcePage: row.sourcePage,
    status: row.status as MarketingEnquiryStatus,
    closeReason: row.closeReason as MarketingEnquiryRecord["closeReason"],
    departmentSlug: row.departmentSlug,
    assignedToUserId: row.assignedToUserId,
    userId: row.userId,
    legalEntityId: row.legalEntityId,
    marketingOptIn: row.marketingOptIn,
    version: row.version,
    createdAt: row.createdAt,
    handledAt: row.handledAt,
    handledByUserId: row.handledByUserId,
    awaitingReplySince: row.awaitingReplySince,
  };
}

function toLotRecord(
  row: typeof marketingEnquiryLot.$inferSelect,
  live: LotEnquiryLiveState | null,
): MarketingEnquiryLotRecord {
  return {
    lotId: row.lotId,
    live,
    lotNumber: row.lotNumber,
    title: row.title,
    artistName: row.artistName,
    saleId: row.saleId,
    saleTitle: row.saleTitle,
    estimateLowMinor: row.estimateLowMinor,
    estimateHighMinor: row.estimateHighMinor,
    estimateCurrency: row.estimateCurrency,
    picturePath: row.picturePath,
  };
}

function toPrivateSaleDetail(
  row: typeof privateSaleEnquiryDetail.$inferSelect,
): PrivateSaleEnquiryDetail {
  return {
    artist: row.artist,
    title: row.title,
    medium: row.medium,
    size: row.size,
    locationTown: row.locationTown,
    locationCountry: row.locationCountry,
    priceInMindMinor: row.priceInMindMinor,
    lookingFor: row.lookingFor,
    budgetBand: row.budgetBand as PrivateSaleEnquiryDetail["budgetBand"],
    timing: row.timing as PrivateSaleEnquiryDetail["timing"],
    contactPreference: row.contactPreference as PrivateSaleEnquiryDetail["contactPreference"],
  };
}

/** What the viewer's capabilities let them see, as a condition on the enquiry table. */
function scopeCondition(scope: EnquiryListFilter["scope"]): SQL {
  const privateIntents = [...PRIVATE_SALE_ENQUIRY_INTENTS];
  const general = and(
    notInArray(marketingEnquiry.intent, privateIntents),
    scope.readsGeneral ? sql`true` : eq(marketingEnquiry.assignedToUserId, scope.viewerUserId),
  ) as SQL;
  if (!scope.readsPrivateSale) return general;
  return or(inArray(marketingEnquiry.intent, privateIntents), general) as SQL;
}

function viewConditions(filter: EnquiryListFilter): SQL[] {
  const criteria = enquiryViewCriteria(filter.view);
  const conditions: SQL[] = [scopeCondition(filter.scope)];
  if (criteria.statuses) conditions.push(inArray(marketingEnquiry.status, [...criteria.statuses]));
  if (criteria.assignee === "viewer") {
    conditions.push(eq(marketingEnquiry.assignedToUserId, filter.scope.viewerUserId));
  } else if (criteria.assignee === "nobody") {
    conditions.push(isNull(marketingEnquiry.assignedToUserId));
  }
  if (criteria.privateSaleOnly) {
    conditions.push(inArray(marketingEnquiry.intent, [...PRIVATE_SALE_ENQUIRY_INTENTS]));
  }
  return conditions;
}

function filterConditions(filter: EnquiryListFilter): SQL[] {
  const conditions: SQL[] = [];
  if (filter.intent) conditions.push(eq(marketingEnquiry.intent, filter.intent));
  if (filter.departmentSlug) {
    conditions.push(eq(marketingEnquiry.departmentSlug, filter.departmentSlug));
  }
  if (filter.status) conditions.push(eq(marketingEnquiry.status, filter.status));
  const search = filter.search?.trim();
  if (search) {
    const pattern = containsPattern(search);
    conditions.push(
      or(
        ilike(marketingEnquiry.name, pattern),
        ilike(marketingEnquiry.email, pattern),
        ilike(marketingEnquiry.reference, pattern),
        sql`exists (select 1 from ${privateSaleEnquiryDetail} where ${privateSaleEnquiryDetail.enquiryId} = ${marketingEnquiry.id} and (${privateSaleEnquiryDetail.artist} ilike ${pattern} or ${privateSaleEnquiryDetail.title} ilike ${pattern}))`,
      ) as SQL,
    );
  }
  if (filter.assignee === "unassigned") {
    conditions.push(isNull(marketingEnquiry.assignedToUserId));
  } else if (filter.assignee) {
    conditions.push(eq(marketingEnquiry.assignedToUserId, filter.assignee));
  }
  return conditions;
}

function listOrder(filter: EnquiryListFilter): "oldest_first" | "newest_first" {
  if (filter.sort) return filter.sort === "oldest" ? "oldest_first" : "newest_first";
  return enquiryViewCriteria(filter.view).order;
}

export class DrizzleMarketingEnquiryRepository implements IMarketingEnquiryRepository {
  constructor(private readonly db: Database) {}

  async createInTransaction(
    tx: Database,
    input: NewMarketingEnquiry,
  ): Promise<MarketingEnquiryRecord> {
    const [row] = await tx
      .insert(marketingEnquiry)
      .values({
        intent: input.intent,
        topic: input.topic,
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        message: input.message,
        sourcePage: input.sourcePage ?? null,
        departmentSlug: input.departmentSlug ?? null,
        assignedToUserId: input.assignedToUserId ?? null,
        userId: input.userId ?? null,
        legalEntityId: input.legalEntityId ?? null,
        marketingOptIn: input.marketingOptIn,
      })
      .returning();
    if (!row) throw new Error("marketing enquiry insert returned no row");
    if (input.privateSale) {
      await tx.insert(privateSaleEnquiryDetail).values({ enquiryId: row.id, ...input.privateSale });
    }
    if (input.lot) {
      // The snapshot is written once, with the enquiry, and never updated.
      await tx.insert(marketingEnquiryLot).values({ enquiryId: row.id, ...input.lot });
    }
    return toRecord(row);
  }

  async findById(id: string): Promise<MarketingEnquiryRecord | null> {
    const [row] = await this.db
      .select()
      .from(marketingEnquiry)
      .where(eq(marketingEnquiry.id, id))
      .limit(1);
    return row ? toRecord(row) : null;
  }

  async lockByIdInTransaction(tx: Database, id: string): Promise<MarketingEnquiryRecord | null> {
    const [row] = await tx
      .select()
      .from(marketingEnquiry)
      .where(eq(marketingEnquiry.id, id))
      .limit(1)
      .for("update");
    return row ? toRecord(row) : null;
  }

  async findByRef(ref: string): Promise<MarketingEnquiryDetailRecord | null> {
    const match = REFERENCE_PATTERN.test(ref)
      ? eq(marketingEnquiry.reference, ref)
      : eq(marketingEnquiry.id, ref);
    const [row] = await this.db.select().from(marketingEnquiry).where(match).limit(1);
    if (!row) return null;
    const [detail] = await this.db
      .select()
      .from(privateSaleEnquiryDetail)
      .where(eq(privateSaleEnquiryDetail.enquiryId, row.id))
      .limit(1);
    const [lotRow] = await this.db
      .select()
      .from(marketingEnquiryLot)
      .where(eq(marketingEnquiryLot.enquiryId, row.id))
      .limit(1);
    const live = lotRow?.lotId ? await this.liveLot(lotRow.lotId) : null;
    const attachments = await this.db
      .select()
      .from(marketingEnquiryAttachment)
      .where(eq(marketingEnquiryAttachment.enquiryId, row.id))
      .orderBy(asc(marketingEnquiryAttachment.kind), asc(marketingEnquiryAttachment.position));
    return {
      ...toRecord(row),
      privateSale: detail ? toPrivateSaleDetail(detail) : null,
      lot: lotRow ? toLotRecord(lotRow, live) : null,
      attachments: attachments.map((a) => ({
        id: a.id,
        uploadObjectId: a.uploadObjectId,
        kind: a.kind as "image" | "document",
        position: a.position,
      })),
    };
  }

  /** The lot as it stands now; null when it is deleted or gone. Read live, never stored. */
  private async liveLot(lotId: string): Promise<LotEnquiryLiveState | null> {
    const [row] = await this.db
      .select({
        status: lot.status,
        winnerId: lot.winnerId,
        buyerLegalEntityId: lot.buyerLegalEntityId,
        endTime: lot.endTime,
        extendedUntil: lot.extendedUntil,
        deletedAt: lot.deletedAt,
      })
      .from(lot)
      .where(eq(lot.id, lotId))
      .limit(1);
    if (!row || row.deletedAt !== null) return null;
    return {
      status: row.status,
      hasWinner: row.winnerId !== null || row.buyerLegalEntityId !== null,
      closedAt: row.extendedUntil ?? row.endTime,
    };
  }

  async list(filter: EnquiryListFilter): Promise<MarketingEnquiryListRecord[]> {
    const order = listOrder(filter);
    const conditions = [...viewConditions(filter), ...filterConditions(filter)];
    if (filter.afterId) {
      // Compared against the anchor row in SQL: a JS Date would drop the microseconds.
      const anchorTime = sql`(select ${marketingEnquiry.createdAt} from ${marketingEnquiry} where ${marketingEnquiry.id} = ${filter.afterId})`;
      const compare = order === "oldest_first" ? gt : lt;
      conditions.push(
        or(
          compare(marketingEnquiry.createdAt, anchorTime),
          and(
            eq(marketingEnquiry.createdAt, anchorTime),
            compare(marketingEnquiry.id, filter.afterId),
          ),
        ) as SQL,
      );
    }
    const direction = order === "oldest_first" ? asc : desc;
    const rows = await this.db
      .select()
      .from(marketingEnquiry)
      .where(and(...conditions))
      .orderBy(direction(marketingEnquiry.createdAt), direction(marketingEnquiry.id))
      .limit(filter.limit + 1);
    const lotIds = rows.filter((r) => r.intent === "lot").map((r) => r.id);
    const lots = lotIds.length
      ? await this.db
          .select({
            enquiryId: marketingEnquiryLot.enquiryId,
            lotNumber: marketingEnquiryLot.lotNumber,
            title: marketingEnquiryLot.title,
          })
          .from(marketingEnquiryLot)
          .where(inArray(marketingEnquiryLot.enquiryId, lotIds))
      : [];
    const byEnquiry = new Map(lots.map((l) => [l.enquiryId, l]));
    return rows.map((row) => {
      const snapshot = byEnquiry.get(row.id);
      return {
        ...toRecord(row),
        lot: snapshot ? { lotNumber: snapshot.lotNumber, title: snapshot.title } : null,
      };
    });
  }

  async countByStatus(filter: EnquiryListFilter): Promise<EnquiryStatusCounts> {
    const { status: _status, afterId: _afterId, ...rest } = filter;
    const rows = await this.db
      .select({ status: marketingEnquiry.status, n: sql<number>`count(*)::int` })
      .from(marketingEnquiry)
      .where(and(...viewConditions(rest), ...filterConditions(rest)))
      .groupBy(marketingEnquiry.status);
    const counts = Object.fromEntries(ENQUIRY_STATUSES.map((s) => [s, 0])) as EnquiryStatusCounts;
    for (const row of rows) counts[row.status as EnquiryStatus] = row.n;
    return counts;
  }

  async findAttachmentFile(
    enquiryId: string,
    attachmentId: string,
  ): Promise<EnquiryAttachmentFile | null> {
    const [row] = await this.db
      .select({
        key: uploadObject.key,
        contentType: sql<string>`coalesce(${uploadObject.actualContentType}, ${uploadObject.declaredContentType})`,
      })
      .from(marketingEnquiryAttachment)
      .innerJoin(uploadObject, eq(uploadObject.id, marketingEnquiryAttachment.uploadObjectId))
      .where(
        and(
          eq(marketingEnquiryAttachment.id, attachmentId),
          eq(marketingEnquiryAttachment.enquiryId, enquiryId),
        ),
      )
      .limit(1);
    return row
      ? { key: row.key, contentType: row.contentType ?? "application/octet-stream" }
      : null;
  }

  async updateInTransaction(
    tx: Database,
    id: string,
    expectedVersion: number,
    change: MarketingEnquiryChange,
  ): Promise<MarketingEnquiryRecord | null> {
    const [row] = await tx
      .update(marketingEnquiry)
      .set({
        ...(change.status !== undefined ? { status: change.status } : {}),
        ...(change.closeReason !== undefined ? { closeReason: change.closeReason } : {}),
        ...(change.assignedToUserId !== undefined
          ? { assignedToUserId: change.assignedToUserId }
          : {}),
        ...(change.closed !== undefined
          ? {
              handledAt: change.closed?.at ?? null,
              handledByUserId: change.closed?.byUserId ?? null,
            }
          : {}),
        ...(change.clearsAwaitingReply ? { awaitingReplySince: null } : {}),
        version: sql`${marketingEnquiry.version} + 1`,
      })
      .where(and(eq(marketingEnquiry.id, id), eq(marketingEnquiry.version, expectedVersion)))
      .returning();
    return row ? toRecord(row) : null;
  }

  async markHandledInTransaction(
    tx: Database,
    id: string,
    handledByUserId: string,
    at: Date,
  ): Promise<MarketingEnquiryRecord | null> {
    const [row] = await tx
      .update(marketingEnquiry)
      .set({
        status: "closed",
        handledAt: at,
        handledByUserId,
        awaitingReplySince: null,
        version: sql`${marketingEnquiry.version} + 1`,
      })
      .where(
        and(
          eq(marketingEnquiry.id, id),
          inArray(marketingEnquiry.status, [...OPEN_ENQUIRY_STATUSES]),
        ),
      )
      .returning();
    return row ? toRecord(row) : null;
  }
}
