import type { Database } from "@auction/db";
import { domainEvent, sale, saleroomEvent, saleroomSession } from "@auction/db/schema";
import { SALEROOM_SESSION_AGGREGATE, SALEROOM_SESSION_LEFT_OPEN_EVENT } from "@auction/domain";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import type {
  ISaleroomSessionOpenSweepReader,
  SaleroomSessionOpenCandidate,
} from "../interfaces/saleroom-session-open-sweep.reader.js";

export class DrizzleSaleroomSessionOpenSweepReader implements ISaleroomSessionOpenSweepReader {
  constructor(private readonly db: Database) {}

  async listCandidates(input: {
    endedBefore: Date;
    idleBefore: Date;
    limit: number;
  }): Promise<SaleroomSessionOpenCandidate[]> {
    // The newest event of each session, from saleroom_event_session_occurred_idx; the sessions
    // are few (one per room sale) and filtered to live or paused first.
    const lastEventAt = sql<Date | null>`(
      select max(${saleroomEvent.occurredAt}) from ${saleroomEvent}
      where ${saleroomEvent.sessionId} = ${saleroomSession.id}
    )`;
    const lastActivityAt = sql<Date>`coalesce(${lastEventAt}, ${saleroomSession.startedAt}, ${saleroomSession.createdAt})`;
    const rows = await this.db
      .select({
        sessionId: saleroomSession.id,
        saleId: saleroomSession.saleId,
        saleTitle: sale.title,
        status: saleroomSession.status,
        lastActivityAt,
        saleEndTime: sale.endTime,
      })
      .from(saleroomSession)
      .innerJoin(sale, eq(sale.id, saleroomSession.saleId))
      .where(
        and(
          inArray(saleroomSession.status, ["live", "paused"]),
          lte(sale.endTime, input.endedBefore),
          sql`${lastActivityAt} <= ${input.idleBefore}`,
        ),
      )
      .orderBy(asc(lastActivityAt), asc(saleroomSession.id))
      .limit(input.limit);
    return rows.map((row) => ({
      ...row,
      status: row.status as "live" | "paused",
      // A raw expression comes back as the driver's text unless it is read as a date here.
      lastActivityAt: new Date(row.lastActivityAt),
    }));
  }

  async lockSession(sessionId: string, tx?: Database): Promise<void> {
    await (tx ?? this.db).execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${SALEROOM_SESSION_LEFT_OPEN_EVENT}:${sessionId}`}))`,
    );
  }

  async alertedOn(sessionId: string, alertDay: string, tx?: Database): Promise<boolean> {
    // domain_events_event_type_aggregate_id_idx (0399) seeks on the type and the session.
    const [row] = await (tx ?? this.db)
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.eventType, SALEROOM_SESSION_LEFT_OPEN_EVENT),
          eq(domainEvent.aggregateType, SALEROOM_SESSION_AGGREGATE),
          eq(domainEvent.aggregateId, sessionId),
          sql`${domainEvent.payload}->>'alertDay' = ${alertDay}`,
        ),
      )
      .limit(1);
    return Boolean(row);
  }
}
