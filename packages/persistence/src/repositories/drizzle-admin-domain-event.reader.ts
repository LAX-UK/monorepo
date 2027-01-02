import type { Database } from "@auction/db";
import { bidIdentityDirectory, bidUserProfile, domainEvent } from "@auction/db/schema";
import { type AccountingOrganisation, redactDomainEventPayload } from "@auction/types";
import { type SQL, and, asc, desc, eq, ilike, inArray, like, or, sql } from "drizzle-orm";
import type { IAdminDomainEventReader } from "../interfaces/admin-domain-event.reader.js";
import type {
  AuditActorRecord,
  AuditLogRecord,
  AuditLogSearchInput,
  AuditLogSearchResult,
  RedactedDomainEventRow,
} from "../interfaces/admin-read-models.js";
import { domainEventCompanyScope } from "../lib/domain-event-company-scope.js";
import { containsPattern, startsWithPattern } from "../lib/like-pattern.js";
import { buildAuditLogWhere } from "./audit-log-sql.js";

const DOMAIN_EVENT_LIST_COLUMNS = {
  id: domainEvent.id,
  aggregateType: domainEvent.aggregateType,
  aggregateId: domainEvent.aggregateId,
  eventType: domainEvent.eventType,
  payload: domainEvent.payload,
  actorUserId: domainEvent.actorUserId,
  actingLegalEntityId: domainEvent.actingLegalEntityId,
  occurredAt: domainEvent.occurredAt,
};

function redactRows(
  rows: Array<{
    id: number;
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload: unknown;
    actorUserId: string | null;
    actingLegalEntityId: string | null;
    occurredAt: Date;
  }>,
  includePii: boolean,
): RedactedDomainEventRow[] {
  return rows.map((r) => ({
    ...r,
    payload: redactDomainEventPayload(r.eventType, r.payload, { includePii }),
  }));
}

/** Every read is limited to the events of `companies` and the shared ones. */
export class DrizzleAdminDomainEventReader implements IAdminDomainEventReader {
  private readonly companyScope: SQL | undefined;

  constructor(
    private readonly db: Database,
    companies: readonly AccountingOrganisation[],
  ) {
    this.companyScope = domainEventCompanyScope(companies);
  }

  async listRedacted(input: {
    limit: number;
    offset?: number;
    eventTypePrefix?: string;
    aggregateType?: string;
    aggregateId?: string;
    eventTypes?: readonly string[];
    newestFirst?: boolean;
    includePii: boolean;
  }): Promise<RedactedDomainEventRow[]> {
    const offset = Math.max(0, input.offset ?? 0);
    const prefix = input.eventTypePrefix?.trim();
    const aggType = input.aggregateType?.trim();
    const aggId = input.aggregateId?.trim();
    if (aggType && aggId) {
      const rows = await this.db
        .select(DOMAIN_EVENT_LIST_COLUMNS)
        .from(domainEvent)
        .where(
          and(
            this.companyScope,
            eq(domainEvent.aggregateType, aggType),
            eq(domainEvent.aggregateId, aggId),
            input.eventTypes ? inArray(domainEvent.eventType, [...input.eventTypes]) : undefined,
          ),
        )
        .orderBy(
          ...(input.newestFirst
            ? [desc(domainEvent.occurredAt), desc(domainEvent.id)]
            : [asc(domainEvent.occurredAt), asc(domainEvent.id)]),
        )
        .offset(offset)
        .limit(input.limit);
      return redactRows(rows, input.includePii);
    }
    const rows = await this.db
      .select(DOMAIN_EVENT_LIST_COLUMNS)
      .from(domainEvent)
      .where(
        and(
          this.companyScope,
          prefix ? like(domainEvent.eventType, startsWithPattern(prefix)) : undefined,
        ),
      )
      .orderBy(desc(domainEvent.id))
      .offset(offset)
      .limit(input.limit);
    return redactRows(rows, input.includePii);
  }

  async actorNames(userIds: readonly string[]): Promise<Map<string, string>> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select({ id: bidIdentityDirectory.subjectId, name: bidIdentityDirectory.name })
      .from(bidIdentityDirectory)
      .where(inArray(bidIdentityDirectory.subjectId, ids));
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  async countForExport(input: {
    aggregateType?: string;
    aggregateId?: string;
  }): Promise<number> {
    const aggType = input.aggregateType?.trim();
    const aggId = input.aggregateId?.trim();
    if (aggType && aggId) {
      const [row] = await this.db
        .select({ n: sql<number>`count(*)::int` })
        .from(domainEvent)
        .where(
          and(
            this.companyScope,
            eq(domainEvent.aggregateType, aggType),
            eq(domainEvent.aggregateId, aggId),
          ),
        );
      return row?.n ?? 0;
    }
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(domainEvent)
      .where(this.companyScope);
    return row?.n ?? 0;
  }

  async searchAuditLog(input: AuditLogSearchInput): Promise<AuditLogSearchResult> {
    const where = and(this.companyScope, buildAuditLogWhere(input));

    const countQuery = this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(domainEvent)
      .leftJoin(bidIdentityDirectory, eq(bidIdentityDirectory.subjectId, domainEvent.actorUserId))
      .leftJoin(bidUserProfile, eq(bidUserProfile.userId, domainEvent.actorUserId));
    const [countRow] = await countQuery.where(where);

    const rowsQuery = this.db
      .select({
        ...DOMAIN_EVENT_LIST_COLUMNS,
        actorName: bidIdentityDirectory.name,
        actorEmail: bidIdentityDirectory.email,
        actorRole: bidUserProfile.role,
      })
      .from(domainEvent)
      .leftJoin(bidIdentityDirectory, eq(bidIdentityDirectory.subjectId, domainEvent.actorUserId))
      .leftJoin(bidUserProfile, eq(bidUserProfile.userId, domainEvent.actorUserId))
      .where(where)
      .orderBy(
        ...(input.sort === "at_asc"
          ? [asc(domainEvent.occurredAt), asc(domainEvent.id)]
          : [desc(domainEvent.occurredAt), desc(domainEvent.id)]),
      )
      .limit(input.limit)
      .offset(input.offset);
    const rows = await rowsQuery;

    return {
      total: countRow?.n ?? 0,
      rows: rows.map(
        ({ actorRole, ...row }): AuditLogRecord => ({
          ...row,
          actorName: row.actorName ?? null,
          actorEmail: row.actorEmail ?? null,
          actorIsStaff: actorRole === "staff",
        }),
      ),
    };
  }

  async searchAuditActors(input: {
    q?: string;
    limit: number;
    staffOnly: boolean;
  }): Promise<AuditActorRecord[]> {
    const text = input.q?.trim();
    const contains = text ? containsPattern(text) : null;
    const clauses = [
      sql`exists (select 1 from ${domainEvent} where ${and(
        eq(domainEvent.actorUserId, bidIdentityDirectory.subjectId),
        this.companyScope,
      )})`,
      input.staffOnly ? eq(bidUserProfile.role, "staff") : undefined,
      contains
        ? or(
            ilike(bidIdentityDirectory.name, contains),
            ilike(bidIdentityDirectory.email, contains),
          )
        : undefined,
    ];
    const rows = await this.db
      .select({
        userId: bidIdentityDirectory.subjectId,
        name: bidIdentityDirectory.name,
        email: bidIdentityDirectory.email,
        role: bidUserProfile.role,
      })
      .from(bidIdentityDirectory)
      .leftJoin(bidUserProfile, eq(bidUserProfile.userId, bidIdentityDirectory.subjectId))
      .where(and(...clauses))
      .orderBy(asc(bidIdentityDirectory.name), asc(bidIdentityDirectory.email))
      .limit(input.limit);
    return rows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      isStaff: row.role === "staff",
    }));
  }
}
