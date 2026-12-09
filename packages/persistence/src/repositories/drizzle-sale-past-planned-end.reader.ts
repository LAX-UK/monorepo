import type { Database } from "@auction/db";
import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import { domainEvent, lot, sale, saleroomSession } from "@auction/db/schema";
import { SALE_AGGREGATE, SALE_PAST_PLANNED_END_EVENT } from "@auction/domain";
import { saleDeliveryModes } from "@auction/types";
import { saleModeEndsManually } from "@auction/validators";
import { and, asc, eq, inArray, lte, notExists, or, sql } from "drizzle-orm";
import type {
  ISalePastPlannedEndReader,
  SalePastPlannedEndCandidate,
} from "../interfaces/sale-past-planned-end.reader.js";

const ROOM_CLOSED_DELIVERY_MODES = saleDeliveryModes.filter(saleModeEndsManually);

/** The alert event for one sale at one planned end: the payload keeps the end as an ISO time. */
function alertForEnd(saleId: unknown, saleEndTime: unknown) {
  return and(
    eq(domainEvent.eventType, SALE_PAST_PLANNED_END_EVENT),
    eq(domainEvent.aggregateType, SALE_AGGREGATE),
    sql`${domainEvent.aggregateId}::text = ${saleId}::text`,
    sql`(${domainEvent.payload}->>'saleEndTime')::timestamptz = ${saleEndTime}::timestamptz`,
  );
}

export class DrizzleSalePastPlannedEndReader implements ISalePastPlannedEndReader {
  constructor(private readonly db: Database) {}

  async listCandidates(input: {
    endedBefore: Date;
    limit: number;
  }): Promise<SalePastPlannedEndCandidate[]> {
    const openLots = sql<number>`count(${lot.id})::int`;
    const runningRoom = this.db
      .select({ one: sql`1` })
      .from(saleroomSession)
      .where(
        and(
          eq(saleroomSession.saleId, sale.id),
          inArray(saleroomSession.status, ["live", "paused"]),
        ),
      );
    const alreadyAlerted = this.db
      .select({ one: sql`1` })
      .from(domainEvent)
      .where(alertForEnd(sale.id, sale.endTime));
    return this.db
      .select({
        saleId: sale.id,
        saleTitle: sale.title,
        saleEndTime: sale.endTime,
        openLots,
      })
      .from(sale)
      .innerJoin(
        lot,
        and(
          eq(lot.saleId, sale.id),
          lotNotDeleted(),
          // Open: active, or scheduled and already due to start.
          or(
            eq(lot.status, "active"),
            and(eq(lot.status, "scheduled"), lte(lot.startTime, input.endedBefore)),
          ),
        ),
      )
      .where(
        and(
          saleNotDeleted(),
          inArray(sale.deliveryMode, ROOM_CLOSED_DELIVERY_MODES),
          inArray(sale.status, ["scheduled", "active"]),
          lte(sale.endTime, input.endedBefore),
          notExists(runningRoom),
          notExists(alreadyAlerted),
        ),
      )
      .groupBy(sale.id, sale.title, sale.endTime)
      .orderBy(asc(sale.endTime), asc(sale.id))
      .limit(input.limit);
  }

  async lockSale(saleId: string, saleEndTime: Date, tx?: Database): Promise<void> {
    await (tx ?? this.db).execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${SALE_PAST_PLANNED_END_EVENT}:${saleId}:${saleEndTime.toISOString()}`}))`,
    );
  }

  async alerted(saleId: string, saleEndTime: Date, tx?: Database): Promise<boolean> {
    // domain_events_event_type_aggregate_id_idx (0399) seeks on the type and the sale.
    const [row] = await (tx ?? this.db)
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(alertForEnd(saleId, saleEndTime.toISOString()))
      .limit(1);
    return Boolean(row);
  }
}
