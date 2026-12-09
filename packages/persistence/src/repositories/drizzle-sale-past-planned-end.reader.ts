import type { Database } from "@auction/db";
import { lotNotDeleted, saleNotDeleted } from "@auction/db";
import { domainEvent, lot, sale, saleroomSession } from "@auction/db/schema";
import { SALE_AGGREGATE, SALE_PAST_PLANNED_END_EVENT } from "@auction/domain";
import { and, asc, eq, inArray, lte, notExists, sql } from "drizzle-orm";
import type {
  ISalePastPlannedEndReader,
  SalePastPlannedEndCandidate,
} from "../interfaces/sale-past-planned-end.reader.js";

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
    return this.db
      .select({
        saleId: sale.id,
        saleTitle: sale.title,
        saleEndTime: sale.endTime,
        openLots,
      })
      .from(sale)
      .innerJoin(lot, and(eq(lot.saleId, sale.id), eq(lot.status, "active"), lotNotDeleted()))
      .where(
        and(
          saleNotDeleted(),
          inArray(sale.deliveryMode, ["onsite", "hybrid"]),
          inArray(sale.status, ["scheduled", "active"]),
          lte(sale.endTime, input.endedBefore),
          notExists(runningRoom),
        ),
      )
      .groupBy(sale.id, sale.title, sale.endTime)
      .orderBy(asc(sale.endTime), asc(sale.id))
      .limit(input.limit);
  }

  async lockSale(saleId: string, tx?: Database): Promise<void> {
    await (tx ?? this.db).execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${SALE_PAST_PLANNED_END_EVENT}:${saleId}`}))`,
    );
  }

  async alerted(saleId: string, tx?: Database): Promise<boolean> {
    const [row] = await (tx ?? this.db)
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.eventType, SALE_PAST_PLANNED_END_EVENT),
          eq(domainEvent.aggregateType, SALE_AGGREGATE),
          eq(domainEvent.aggregateId, saleId),
        ),
      )
      .limit(1);
    return Boolean(row);
  }
}
