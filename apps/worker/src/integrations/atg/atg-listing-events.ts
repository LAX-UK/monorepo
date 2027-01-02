import type { Database } from "@auction/db";
import { saleNotDeleted } from "@auction/db";
import { atgAuctionLink, atgLotLink, domainEvent, sale } from "@auction/db/schema";
import { saleIsLiveOnAtgSql } from "@auction/persistence/lib";
import { and, count, eq } from "drizzle-orm";
import type { IWorkerDomainEventSink } from "../../interfaces/worker-domain-event-sink.js";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const SALE_LISTED = "sale.partner_listed";
const LOT_LISTED = "lot.partner_listed";

/**
 * The domain events that tell the alerts about a sale on ATG, whose LAX row stays a draft. Each is
 * written once, in the caller's transaction, and only for a sale the public can see on ATG.
 */
export class AtgListingEvents {
  constructor(private readonly events: IWorkerDomainEventSink) {}

  /** Serialises the writers of one sale until the transaction ends. */
  async lockSale(tx: Tx, saleId: string): Promise<void> {
    await tx
      .select({ saleId: atgAuctionLink.saleId })
      .from(atgAuctionLink)
      .where(eq(atgAuctionLink.saleId, saleId))
      .for("update");
  }

  async saleListed(tx: Tx, saleId: string): Promise<void> {
    await this.lockSale(tx, saleId);
    if (!(await this.isPublicOnAtg(tx, saleId))) return;
    if (await this.isRecorded(tx, "sale", saleId, SALE_LISTED)) return;
    const [lots] = await tx
      .select({ n: count() })
      .from(atgLotLink)
      .where(eq(atgLotLink.saleId, saleId));
    await this.events.withTx(tx).publish({
      aggregateType: "sale",
      aggregateId: saleId,
      eventType: SALE_LISTED,
      // ATG publishing has no "Announce" box, so a listing announces.
      payload: { saleId, announce: true, lotCount: Number(lots?.n ?? 0) },
      producer: "apps/worker",
    });
  }

  /** A lot in the sale when it was listed is covered by the sale's own event. */
  async lotListed(tx: Tx, link: { saleId: string; lotId: string }): Promise<void> {
    if (!(await this.isRecorded(tx, "sale", link.saleId, SALE_LISTED))) return;
    if (!(await this.isPublicOnAtg(tx, link.saleId))) return;
    if (await this.isRecorded(tx, "lot", link.lotId, LOT_LISTED)) return;
    await this.events.withTx(tx).publish({
      aggregateType: "lot",
      aggregateId: link.lotId,
      eventType: LOT_LISTED,
      payload: { saleId: link.saleId },
      producer: "apps/worker",
    });
  }

  /** The public catalogue's own rule, so alerts never name a sale the pages hide. */
  private async isPublicOnAtg(tx: Tx, saleId: string): Promise<boolean> {
    const [row] = await tx
      .select({ id: sale.id })
      .from(sale)
      .where(
        and(
          eq(sale.id, saleId),
          eq(sale.status, "draft"),
          saleNotDeleted(),
          saleIsLiveOnAtgSql(sale.id),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  private async isRecorded(
    tx: Tx,
    aggregateType: "sale" | "lot",
    aggregateId: string,
    eventType: string,
  ): Promise<boolean> {
    const [row] = await tx
      .select({ id: domainEvent.id })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateType, aggregateType),
          eq(domainEvent.aggregateId, aggregateId),
          eq(domainEvent.eventType, eventType),
        ),
      )
      .limit(1);
    return row !== undefined;
  }
}
