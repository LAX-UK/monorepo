import type { Database } from "@auction/db";
import {
  domainEvent,
  legalEntity,
  payment,
  payout,
  payoutLine,
  privateSaleDeal,
  saleSellerTerms,
} from "@auction/db/schema";
import {
  DISPUTE_STATUSES_WITHOUT_LOSS,
  TRANSFER_OUTCOME_UNKNOWN_PREFIX,
  dealPayoutAmounts,
  isFrozen,
  minorUnitsToMoneyString,
  openPayoutPosition,
  parsePayoutSearch,
} from "@auction/domain";
import type {
  Payout,
  PayoutLine,
  PayoutLineKind,
  PayoutSellerTermsTotals,
  PayoutStatus,
} from "@auction/types";
import {
  type SQL,
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notLike,
  or,
  sql,
} from "drizzle-orm";
import type {
  CreatePayoutInput,
  HoldLineInput,
  IPayoutProcessorReader,
  IPayoutRepository,
  InsertPayoutLineInput,
  ListPayoutsFilter,
  OpenPayoutPositionRow,
  PaymentOpenFacts,
  PayoutDisbursementRow,
  PayoutFreezeRow,
  PayoutLineLocationRow,
  PendingPaymentRow,
  ReconcileStripeTransferPatch,
  SellerClawbackFacts,
} from "../interfaces/payout.repository.js";
import { queryCreatedAtDailyCounts } from "./created-at-daily-count.query.js";
import { SETTLED_OUTSIDE_EVENT } from "./drizzle-staff-seller-proceeds.reader.js";
import {
  sendStalledSql,
  sendUnsentMinorSql,
  sendWaitingOnStripeSql,
} from "./payout-send-activity.sql.js";
import { SALE_LINE_TERMS_COLUMNS, saleLinePaymentFacts } from "./sale-line-facts.js";
import { sellerTermsSnapshotFromRow } from "./seller-terms-row.js";

type PayoutRow = typeof payout.$inferSelect;
type PayoutLineRow = typeof payoutLine.$inferSelect;

function sellerTermsTotalsOf(row: PayoutRow): PayoutSellerTermsTotals | null {
  if (row.hammerAmount === null || row.commissionAmount === null) return null;
  if (row.commissionVatAmount === null) return null;
  return {
    hammer: String(row.hammerAmount),
    commission: String(row.commissionAmount),
    commissionVat: String(row.commissionVatAmount),
  };
}

/** The three seller-terms totals as stored: all set, or all empty. */
function sellerTermsTotalsColumns(totals: PayoutSellerTermsTotals | null | undefined) {
  return {
    hammerAmount: totals?.hammer ?? null,
    commissionAmount: totals?.commission ?? null,
    commissionVatAmount: totals?.commissionVat ?? null,
  };
}

function rowToPayout(row: PayoutRow): Payout {
  return {
    id: row.id,
    legalEntityId: row.legalEntityId,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    grossAmount: String(row.grossAmount),
    platformFee: String(row.platformFee),
    stripeFee: String(row.stripeFee),
    netAmount: String(row.netAmount),
    currency: row.currency,
    status: row.status as PayoutStatus,
    stripeTransferId: row.stripeTransferId ?? null,
    xeroBillId: row.xeroBillId ?? null,
    failureReason: row.failureReason ?? null,
    processedAt: row.processedAt ?? null,
    statementUrl: row.statementUrl ?? null,
    statementGenerationError: row.statementGenerationError ?? null,
    createdAt: row.createdAt,
    sendNeedsAttentionAt: row.sendNeedsAttentionAt ?? null,
    sellerTermsTotals: sellerTermsTotalsOf(row),
  };
}

/**
 * A line read through a payout is on that payout. A line held for the seller's next payout has no
 * payout, and no query here returns one.
 */
function payoutIdOfLine(row: PayoutLineRow): string {
  if (row.payoutId === null) throw new Error(`payout line ${row.id} is held, not on a payout`);
  return row.payoutId;
}

function rowToLine(row: PayoutLineRow): PayoutLine {
  return {
    id: row.id,
    payoutId: payoutIdOfLine(row),
    paymentId: row.paymentId ?? null,
    privateSaleDealId: row.privateSaleDealId ?? null,
    sellerTermsId: row.sellerTermsId ?? null,
    buyerRefundPence: row.buyerRefundPence ?? null,
    amount: String(row.amount),
    kind: row.kind as PayoutLineKind,
    createdByUserId: row.createdByUserId ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt,
  };
}

/**
 * A deal's sale line splits like a lot's: the price, and the commission and agreed costs taken
 * from it, so the payout's totals and the statement add up the same way.
 */
function dealLineFacts(deal: {
  dealPriceMinor: number | null;
  dealCommissionBps: number | null;
  dealCostsMinor: number | null;
}): { amount: string; platformFee: string } | null {
  if (deal.dealPriceMinor === null || deal.dealCostsMinor === null) return null;
  const amounts = dealPayoutAmounts({
    priceMinor: deal.dealPriceMinor,
    sellerCommissionBps: deal.dealCommissionBps,
    costsMinor: deal.dealCostsMinor,
  });
  if (!amounts) return null;
  return {
    amount: minorUnitsToMoneyString(BigInt(amounts.grossMinor)),
    platformFee: minorUnitsToMoneyString(BigInt(amounts.deductionsMinor)),
  };
}

/**
 * The buyer refunds a payment's refund lines answered for, in pence, added up with their sign: a
 * line taking back a failed refund answers for a negative buyer refund and cancels the charge it
 * reverses. A line written before lines recorded it answered for its own amount, with its sign (a
 * charge was the buyer's refund, and a compensating line from a failed refund cancels it), as the
 * buyer's refund top-up reads it (0378).
 */
function refundLinesAnsweredSql(paymentId: SQL): SQL {
  return sql`COALESCE((
    SELECT SUM(COALESCE(pl.buyer_refund_pence, round(-pl.amount * 100)))
    FROM payout_line pl WHERE pl.payment_id = ${paymentId} AND pl.kind = 'refund'
  ), 0)`;
}

/**
 * True when staff recorded the payment as a bank transfer that arrived: the event carries the day
 * it was received. This, and not "captured with no charge", is what lets a payment with no Stripe
 * charge join a payout, so a payment someone marked captured with no money behind it never does.
 */
function recordedBankTransferEvent(paymentId: SQL): SQL {
  return sql`EXISTS (
      SELECT 1 FROM domain_events be
      WHERE be.aggregate_type = 'payment'
        AND be.aggregate_id = ${paymentId}::text
        AND be.event_type = 'payment.bank_transfer_recorded'
        AND be.payload->>'receivedOn' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    )`;
}

/**
 * A lot payment waiting for a payout run: captured, for more than nothing, on no payout yet, not
 * LAX's own stock (whose proceeds are LAX's and are never paid out), and not a sale staff marked
 * as settled with the seller outside LAX (an ATG sale paid by hand is never paid again by a run).
 * It must also be backed by money that arrived: a Stripe charge or payment intent. A "Pay several"
 * group settlement captures every member with the group's payment intent, so real group payments
 * are covered. Belonging to a group is not proof: the link is written when the buyer starts the
 * checkout, before any money moves. A payment marked captured by hand with no charge or intent has
 * no money behind it, so a run never pays the seller for it.
 * It is also held while a dispute on its charge still waits for staff to allocate it (a combined
 * or unmatched charge): nobody yet knows whose payout it comes out of, so no candidate invoice is
 * paid until the case is allocated or ends without a loss.
 */
function awaitingSettlement(): SQL {
  return sql`"payment"."status" = 'captured'
    AND ("payment"."amount")::numeric > 0
    AND (
      "payment"."stripe_charge_id" IS NOT NULL
      OR "payment"."stripe_payment_intent_id" IS NOT NULL
      OR ${recordedBankTransferEvent(sql`"payment"."id"`)}
    )
    AND NOT EXISTS (
      SELECT 1 FROM payout_line pl
      WHERE pl.payment_id = "payment"."id" AND pl.kind = 'sale'
    )
    AND NOT EXISTS (
      SELECT 1 FROM sale_seller_terms sst
      WHERE sst.payment_id = "payment"."id" AND sst.basis = 'lax_owned'
    )
    AND NOT EXISTS (
      SELECT 1 FROM domain_events de
      WHERE de.aggregate_type = 'lot'
        AND de.aggregate_id = "payment"."lot_id"::text
        AND de.event_type = ${SETTLED_OUTSIDE_EVENT}
    )
    AND NOT ${paymentInUnallocatedDispute(sql`"payment"."id"`)}`;
}

const OPEN_LOSS_STATUS_LIST = sql.join(
  DISPUTE_STATUSES_WITHOUT_LOSS.map((status) => sql`${status}`),
  sql`, `,
);

/**
 * True while a lot payment is a candidate of a dispute case that still waits for staff to allocate
 * it (the same test as the domain's `isDisputeAwaitingAllocation`).
 */
export function paymentInUnallocatedDispute(paymentId: SQL): SQL {
  return sql`EXISTS (
      SELECT 1 FROM dispute_case_candidate dcc
      JOIN dispute_case dc ON dc.id = dcc.case_id
      WHERE dcc.payment_id = ${paymentId}
        AND dc.allocation_state = 'needs_allocation'
        AND dc.status NOT IN (${OPEN_LOSS_STATUS_LIST})
    )`;
}

/** The statuses a dispute ends in: won, lost, closed with a warning or prevented. */
const FINAL_DISPUTE_STATUS_LIST = sql.join(
  [...DISPUTE_STATUSES_WITHOUT_LOSS, "lost"].map((status) => sql`${status}`),
  sql`, `,
);

/**
 * True while a dispute on the payment has not reached a final status, whether or not staff have
 * allocated it. A lost dispute is final: its funds were withdrawn and the dispute line is on the
 * seller's ledger, so the sale joins a payout and nets against it. This one predicate is what a
 * run, and holding or returning a lot, ask, so the two cannot drift apart.
 */
export function paymentInLiveDispute(paymentId: SQL): SQL {
  return sql`EXISTS (
      SELECT 1 FROM dispute_case_candidate dcc
      JOIN dispute_case dc ON dc.id = dcc.case_id
      WHERE dcc.payment_id = ${paymentId}
        AND dc.status NOT IN (${FINAL_DISPUTE_STATUS_LIST})
    )`;
}

/** True while a buyer refund of the payment that Stripe has not finished is being watched. */
export function paymentRefundInFlight(paymentId: SQL): SQL {
  return sql`EXISTS (
      SELECT 1 FROM stripe_refund_watch w
      WHERE w.payment_id = ${paymentId} AND w.settled_at IS NULL
    )`;
}

/**
 * True while a private-sale deal's card payment is the charge of a dispute case that still waits
 * for staff to allocate it. Such a charge matches no lot payment, so it has no candidate rows and
 * is matched on the Stripe charge or payment intent instead.
 */
export function dealInUnallocatedDispute(dealId: SQL): SQL {
  return sql`EXISTS (
      SELECT 1 FROM private_sale_deal_payment dp
      JOIN dispute_case dc
        ON dc.stripe_charge_id = dp.stripe_charge_id
        OR (dc.stripe_payment_intent_id IS NOT NULL
            AND dc.stripe_payment_intent_id = dp.stripe_payment_intent_id)
      WHERE dp.deal_id = ${dealId}
        AND dc.allocation_state = 'needs_allocation'
        AND dc.status NOT IN (${OPEN_LOSS_STATUS_LIST})
    )`;
}

/**
 * True when a private-sale deal was paid by a bank transfer that finance recorded by hand: its
 * paid payment carries the transfer's bank reference and no Stripe charge or payment intent, so
 * the money never reached the platform's Stripe balance.
 */
export function dealPaidOutsideStripe(dealId: SQL): SQL {
  return sql`EXISTS (
      SELECT 1 FROM private_sale_deal_payment dp
      WHERE dp.deal_id = ${dealId}
        AND dp.status = 'paid'
        AND dp.bank_reference IS NOT NULL
        AND dp.stripe_charge_id IS NULL
        AND dp.stripe_payment_intent_id IS NULL
    )`;
}

/** Escapes `%`, `_` and `\\` so typed text is matched literally by LIKE. */
function likeLiteral(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * The WHERE clause of the admin payout list. A search matches a payout reference
 * (`PO-YYYY-XXXXXXXX`: id prefix plus the year the period ends), the start of a payout id, or
 * the seller's name.
 */
function listWhere(filter: Omit<ListPayoutsFilter, "limit" | "offset">): SQL | undefined {
  const search = filter.search ? parsePayoutSearch(filter.search) : null;
  let searchCondition: SQL | undefined;
  if (search?.kind === "reference") {
    searchCondition = sql`${payout.id}::text like ${`${likeLiteral(search.idPrefix)}%`} and extract(year from ${payout.periodEnd} at time zone 'UTC') = ${search.year}`;
  } else if (search?.kind === "id") {
    searchCondition = sql`${payout.id}::text like ${`${likeLiteral(search.idPrefix)}%`}`;
  } else if (search?.kind === "text") {
    searchCondition = sql`${payout.legalEntityId} in (select ${legalEntity.id} from ${legalEntity} where ${legalEntity.displayName} ilike ${`%${likeLiteral(search.text)}%`})`;
  }
  const conditions = [
    filter.legalEntityId ? eq(payout.legalEntityId, filter.legalEntityId) : undefined,
    filter.status ? eq(payout.status, filter.status) : undefined,
    filter.needsAttention
      ? sql`${payout.status} = 'sending' AND ${payout.sendNeedsAttentionAt} IS NOT NULL`
      : undefined,
    searchCondition,
  ].filter((c): c is NonNullable<typeof c> => c !== undefined);
  return conditions.length > 0 ? and(...conditions) : undefined;
}

/**
 * The per-seller settlement lock: a payout run holds it for its whole transaction, and anything
 * that changes what a run would pay a seller takes it first, in the same order (this lock, then
 * the payment rows in id order, then seller terms and payouts).
 */
export function settlementLockSql(legalEntityId: string): SQL {
  return sql`select pg_advisory_xact_lock(hashtext(${`payout_settlement:${legalEntityId}`}))`;
}

/**
 * A payout that can take new lines: only one whose transfer has not started, since once the
 * transfer amount is read a line would change the record but not the money sent. The same holds
 * after an attempt whose outcome is unknown, as Stripe may hold a transfer for the amount it read
 * (see `payoutTakesLines`).
 */
function payoutTakesLinesSql(): SQL | undefined {
  return and(
    eq(payout.status, "scheduled"),
    // An approval to pay it outside Stripe in force freezes it, as `findOpenPayoutPosition` reads.
    sql`NOT EXISTS (
      SELECT 1 FROM payout_approval pa
      WHERE pa.payout_id = "payout"."id" AND pa.kind = 'payment' AND pa.method = 'outside_stripe'
        AND pa.approved_at IS NOT NULL AND pa.withdrawn_at IS NULL AND pa.consumed_at IS NULL
    )`,
    or(
      isNull(payout.failureReason),
      notLike(payout.failureReason, `${TRANSFER_OUTCOME_UNKNOWN_PREFIX}%`),
    ),
  );
}

/**
 * The freeze moment a status change writes. Leaving `scheduled` stamps it (once); a payout back to
 * `scheduled` has none. A change between two other statuses leaves it as it was.
 */
function frozenAtFor(status: PayoutStatus): { frozenAt: Date | null | SQL } {
  if (status === "scheduled") return { frozenAt: null };
  return {
    frozenAt: sql`CASE WHEN ${payout.status} = 'scheduled' THEN now() ELSE ${payout.frozenAt} END`,
  };
}

/**
 * The time pay was last pressed: set each time the payout enters `sending`, and kept afterwards. A
 * payout that has it went through the per-line send, so the single-transfer path never sends it,
 * whatever state it ended in (including a failure that wrote no transfer at all).
 */
/**
 * A sale line whose Stripe transfer exists, is being made or may exist, on any payout: such a lot is
 * never put on a payout again, whatever its state says, or the seller could be paid twice.
 */
const lineHasLiveTransferSql = (lineId: SQL) => sql`EXISTS (
  SELECT 1 FROM payout_disbursement d
   WHERE d.line_id = ${lineId} AND d.method = 'stripe' AND NOT d.legacy
     AND d.status IN ('pending', 'created', 'outcome_unknown'))`;

function sendClockFor(status: PayoutStatus): {
  sendRequestedAt?: Date | null | SQL;
  sendRequeuedAt?: Date | null | SQL;
  sendRequeueCount?: number | SQL;
  sendNeedsAttentionAt?: Date | null | SQL;
} {
  // Only on entering `sending`: writing `sending` again leaves the clock and the sweep's notes be.
  return status === "sending"
    ? {
        sendRequestedAt: sql`CASE WHEN ${payout.status} = 'sending' THEN ${payout.sendRequestedAt} ELSE now() END`,
        sendRequeuedAt: sql`CASE WHEN ${payout.status} = 'sending' THEN ${payout.sendRequeuedAt} ELSE NULL END`,
        sendRequeueCount: sql`CASE WHEN ${payout.status} = 'sending' THEN ${payout.sendRequeueCount} ELSE 0 END`,
        sendNeedsAttentionAt: sql`CASE WHEN ${payout.status} = 'sending' THEN ${payout.sendNeedsAttentionAt} ELSE NULL END`,
      }
    : {};
}

export class DrizzlePayoutRepository implements IPayoutRepository, IPayoutProcessorReader {
  constructor(private readonly db: Database) {}

  async create(input: CreatePayoutInput): Promise<Payout> {
    const [row] = await this.db
      .insert(payout)
      .values({
        legalEntityId: input.legalEntityId,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        grossAmount: input.grossAmount,
        platformFee: input.platformFee,
        stripeFee: input.stripeFee,
        netAmount: input.netAmount,
        currency: input.currency,
        status: "scheduled",
        // Billed when it stops taking lines, so the bill is dated that day (migration 0428).
        billAtCreation: false,
        ...sellerTermsTotalsColumns(input.sellerTermsTotals),
      })
      .returning();
    if (!row) throw new Error("payout_create_failed");
    return rowToPayout(row);
  }

  async insertLine(input: InsertPayoutLineInput): Promise<PayoutLine> {
    const [row] = await this.db
      .insert(payoutLine)
      .values({
        payoutId: input.payoutId,
        paymentId: input.paymentId,
        amount: input.amount,
        kind: input.kind,
        createdByUserId: input.createdByUserId,
        note: input.note,
        sourceEventId: input.sourceEventId ?? null,
        sellerTermsId: input.sellerTermsId ?? null,
        buyerRefundPence: input.buyerRefundPence ?? null,
        paidOn: input.paidOn ?? null,
        clearedOn: input.clearedOn ?? null,
        payBy: input.payBy ?? null,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      const existing = await this.db
        .select()
        .from(payoutLine)
        .where(
          and(
            eq(payoutLine.payoutId, input.payoutId),
            input.paymentId
              ? eq(payoutLine.paymentId, input.paymentId)
              : sql`${payoutLine.paymentId} IS NULL`,
            eq(payoutLine.kind, input.kind),
            input.sourceEventId
              ? eq(payoutLine.sourceEventId, input.sourceEventId)
              : sql`${payoutLine.sourceEventId} IS NULL`,
          ),
        )
        .limit(1);
      if (existing[0]) return rowToLine(existing[0]);
      throw new Error("payout_line_insert_failed");
    }
    return rowToLine(row);
  }

  async tryInsertSaleLine(input: InsertPayoutLineInput): Promise<PayoutLine | null> {
    try {
      return await this.insertLine(input);
    } catch {
      if (!input.paymentId || input.kind !== "sale") {
        throw new Error("payout_line_insert_failed");
      }
      const [linked] = await this.db
        .select()
        .from(payoutLine)
        .where(and(eq(payoutLine.paymentId, input.paymentId), eq(payoutLine.kind, "sale")))
        .limit(1);
      if (linked) {
        if (linked.payoutId === input.payoutId) return rowToLine(linked);
        return null;
      }
      throw new Error("payout_line_insert_failed");
    }
  }

  async list(filter: ListPayoutsFilter): Promise<Payout[]> {
    const where = listWhere(filter);
    const limit = filter.limit ?? 50;
    const offset = filter.offset ?? 0;

    // The seller's name comes with the row, so a list page never looks sellers up one by one.
    const payoutRef = sql`"payout"`;
    const base = this.db
      .select({
        payout,
        legalEntityName: legalEntity.displayName,
        waitingOnStripe: sql<boolean>`${sendWaitingOnStripeSql(payoutRef)}`,
        stalled: sql<boolean>`${sendStalledSql(payoutRef)}`,
        unsentMinor: sql<number>`${sendUnsentMinorSql(payoutRef)}`,
      })
      .from(payout)
      .leftJoin(legalEntity, eq(legalEntity.id, payout.legalEntityId));
    const rows = await (where ? base.where(where) : base)
      .orderBy(desc(payout.periodEnd))
      .limit(limit)
      .offset(offset);
    return rows.map((row) => ({
      ...rowToPayout(row.payout),
      legalEntityName: row.legalEntityName?.trim() || null,
      sendWaitingOnStripe: row.waitingOnStripe === true,
      sendStalled: row.stalled === true,
      sendUnsentMinor: Number(row.unsentMinor),
    }));
  }

  async countMatching(filter: Omit<ListPayoutsFilter, "limit" | "offset">): Promise<number> {
    const where = listWhere(filter);
    const [row] = await (where
      ? this.db.select({ n: sql<number>`count(*)::int` }).from(payout).where(where)
      : this.db.select({ n: sql<number>`count(*)::int` }).from(payout));
    return row?.n ?? 0;
  }

  async summarizeMatching(
    filter: Omit<ListPayoutsFilter, "limit" | "offset">,
  ): Promise<import("../interfaces/payout.repository.js").AdminPayoutListSummary> {
    const where = listWhere(filter);

    const [row] = await (where
      ? this.db
          .select({
            total: sql<number>`count(*)::int`,
            scheduled: sql<number>`count(*) filter (where ${payout.status} = 'scheduled')::int`,
            inTransit: sql<number>`count(*) filter (where ${payout.status} = 'in_transit')::int`,
            paid: sql<number>`count(*) filter (where ${payout.status} = 'paid')::int`,
            failed: sql<number>`count(*) filter (where ${payout.status} = 'failed')::int`,
            reversed: sql<number>`count(*) filter (where ${payout.status} = 'reversed')::int`,
            clawbackPending: sql<number>`count(*) filter (where ${payout.status} = 'clawback_pending')::int`,
            transferBlocked: sql<number>`count(*) filter (where ${payout.status} = 'transfer_blocked')::int`,
            needsAttention: sql<number>`count(*) filter (where ${payout.status} = 'sending' and ${payout.sendNeedsAttentionAt} is not null)::int`,
            totalNet: sql<string>`coalesce(sum(${payout.netAmount})::text, '0')`,
            inFlightCount: sql<number>`count(*) filter (where ${payout.status} in ('scheduled', 'sending', 'in_transit'))::int`,
            missingTransferRefCount: sql<number>`count(*) filter (where ${payout.status} in ('scheduled', 'sending', 'in_transit') and (${payout.stripeTransferId} is null or btrim(${payout.stripeTransferId}) = '') and not exists (select 1 from payout_disbursement d where d.payout_id = ${payout.id} and d.method = 'stripe' and not d.legacy))::int`,
            withFailureReasonCount: sql<number>`count(*) filter (where ${payout.failureReason} is not null and btrim(${payout.failureReason}) <> '')::int`,
            withStatementErrorCount: sql<number>`count(*) filter (where ${payout.statementGenerationError} is not null and btrim(${payout.statementGenerationError}) <> '')::int`,
            clawbackCount: sql<number>`count(*) filter (where ${payout.status} = 'clawback_pending')::int`,
            failedCount: sql<number>`count(*) filter (where ${payout.status} = 'failed')::int`,
            reversedCount: sql<number>`count(*) filter (where ${payout.status} = 'reversed')::int`,
            blockerPayoutCount: sql<number>`count(*) filter (where ${payout.failureReason} is not null or ${payout.statementGenerationError} is not null or ${payout.status} in ('clawback_pending', 'failed', 'reversed', 'transfer_blocked'))::int`,
          })
          .from(payout)
          .where(where)
      : this.db
          .select({
            total: sql<number>`count(*)::int`,
            scheduled: sql<number>`count(*) filter (where ${payout.status} = 'scheduled')::int`,
            inTransit: sql<number>`count(*) filter (where ${payout.status} = 'in_transit')::int`,
            paid: sql<number>`count(*) filter (where ${payout.status} = 'paid')::int`,
            failed: sql<number>`count(*) filter (where ${payout.status} = 'failed')::int`,
            reversed: sql<number>`count(*) filter (where ${payout.status} = 'reversed')::int`,
            clawbackPending: sql<number>`count(*) filter (where ${payout.status} = 'clawback_pending')::int`,
            transferBlocked: sql<number>`count(*) filter (where ${payout.status} = 'transfer_blocked')::int`,
            needsAttention: sql<number>`count(*) filter (where ${payout.status} = 'sending' and ${payout.sendNeedsAttentionAt} is not null)::int`,
            totalNet: sql<string>`coalesce(sum(${payout.netAmount})::text, '0')`,
            inFlightCount: sql<number>`count(*) filter (where ${payout.status} in ('scheduled', 'sending', 'in_transit'))::int`,
            missingTransferRefCount: sql<number>`count(*) filter (where ${payout.status} in ('scheduled', 'sending', 'in_transit') and (${payout.stripeTransferId} is null or btrim(${payout.stripeTransferId}) = '') and not exists (select 1 from payout_disbursement d where d.payout_id = ${payout.id} and d.method = 'stripe' and not d.legacy))::int`,
            withFailureReasonCount: sql<number>`count(*) filter (where ${payout.failureReason} is not null and btrim(${payout.failureReason}) <> '')::int`,
            withStatementErrorCount: sql<number>`count(*) filter (where ${payout.statementGenerationError} is not null and btrim(${payout.statementGenerationError}) <> '')::int`,
            clawbackCount: sql<number>`count(*) filter (where ${payout.status} = 'clawback_pending')::int`,
            failedCount: sql<number>`count(*) filter (where ${payout.status} = 'failed')::int`,
            reversedCount: sql<number>`count(*) filter (where ${payout.status} = 'reversed')::int`,
            blockerPayoutCount: sql<number>`count(*) filter (where ${payout.failureReason} is not null or ${payout.statementGenerationError} is not null or ${payout.status} in ('clawback_pending', 'failed', 'reversed', 'transfer_blocked'))::int`,
          })
          .from(payout));

    const stats = row ?? {
      total: 0,
      scheduled: 0,
      inTransit: 0,
      paid: 0,
      failed: 0,
      reversed: 0,
      clawbackPending: 0,
      transferBlocked: 0,
      needsAttention: 0,
      totalNet: "0",
      inFlightCount: 0,
      missingTransferRefCount: 0,
      withFailureReasonCount: 0,
      withStatementErrorCount: 0,
      clawbackCount: 0,
      failedCount: 0,
      reversedCount: 0,
      blockerPayoutCount: 0,
    };

    return {
      total: stats.total,
      scheduled: stats.scheduled,
      inTransit: stats.inTransit,
      paid: stats.paid,
      failed: stats.failed,
      reversed: stats.reversed,
      clawbackPending: stats.clawbackPending,
      transferBlocked: stats.transferBlocked,
      needsAttention: stats.needsAttention,
      totalNet: stats.totalNet,
      readiness: {
        inFlightCount: stats.inFlightCount,
        missingTransferRefCount: stats.missingTransferRefCount,
        withFailureReasonCount: stats.withFailureReasonCount,
        withStatementErrorCount: stats.withStatementErrorCount,
        clawbackCount: stats.clawbackCount,
        failedCount: stats.failedCount,
        reversedCount: stats.reversedCount,
        blockerPayoutCount: stats.blockerPayoutCount,
      },
    };
  }

  async findById(payoutId: string): Promise<Payout | null> {
    const rows = await this.db.select().from(payout).where(eq(payout.id, payoutId)).limit(1);
    return rows[0] ? rowToPayout(rows[0]) : null;
  }

  async findByIdForUpdate(payoutId: string): Promise<Payout | null> {
    const rows = await this.db
      .select()
      .from(payout)
      .where(eq(payout.id, payoutId))
      .limit(1)
      .for("update");
    return rows[0] ? rowToPayout(rows[0]) : null;
  }

  async lockPayment(paymentId: string): Promise<void> {
    await this.db
      .select({ id: payment.id })
      .from(payment)
      .where(eq(payment.id, paymentId))
      .for("update");
  }

  async lockSettlementForEntity(legalEntityId: string): Promise<void> {
    await this.db.execute(settlementLockSql(legalEntityId));
  }

  async lockPendingPayments(legalEntityId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: payment.id })
      .from(payment)
      .where(and(eq(payment.sellerLegalEntityId, legalEntityId), awaitingSettlement()))
      .orderBy(asc(payment.id))
      .for("update");
    const ids = rows.map((row) => row.id);
    // A refund the previous release handled has a payout line and no row in the buyer's refund
    // record until the backfill is run again. Copied now, under the lock, as the refund paths do,
    // it is part of what the run reads as refunded before payout.
    for (const id of ids) {
      await this.db.execute(sql`SELECT payment_refund_backfill_from_payout_lines(${id}::uuid)`);
    }
    return ids;
  }

  async updateXeroBillId(payoutId: string, xeroBillId: string): Promise<void> {
    await this.db.update(payout).set({ xeroBillId }).where(eq(payout.id, payoutId));
  }

  async findByStripeTransferId(stripeTransferId: string): Promise<Payout | null> {
    const rows = await this.db
      .select()
      .from(payout)
      .where(eq(payout.stripeTransferId, stripeTransferId))
      .limit(1);
    return rows[0] ? rowToPayout(rows[0]) : null;
  }

  async listProcessorUserIds(payoutId: string): Promise<string[]> {
    const actedOn = await this.db
      .selectDistinct({ userId: domainEvent.actorUserId })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateType, "payout"),
          eq(domainEvent.aggregateId, payoutId),
          isNotNull(domainEvent.actorUserId),
          ne(domainEvent.eventType, "payout.reversed"),
        ),
      );
    const wroteLines = await this.db
      .selectDistinct({ userId: payoutLine.createdByUserId })
      .from(payoutLine)
      .where(
        and(
          eq(payoutLine.payoutId, payoutId),
          isNotNull(payoutLine.createdByUserId),
          ne(payoutLine.kind, "reversal"),
        ),
      );
    const ids = new Set<string>();
    for (const row of [...actedOn, ...wroteLines]) if (row.userId) ids.add(row.userId);
    return [...ids];
  }

  async listLines(payoutId: string): Promise<PayoutLine[]> {
    const rows = await this.db
      .select({
        line: payoutLine,
        paymentAmount: payment.amount,
        paymentPlatformFee: payment.platformFee,
        ...SALE_LINE_TERMS_COLUMNS,
        dealPriceMinor: privateSaleDeal.priceMinor,
        dealCommissionBps: privateSaleDeal.sellerCommissionBps,
        dealCostsMinor: privateSaleDeal.costsMinor,
      })
      .from(payoutLine)
      .leftJoin(payment, eq(payment.id, payoutLine.paymentId))
      .leftJoin(saleSellerTerms, eq(saleSellerTerms.id, payoutLine.sellerTermsId))
      .leftJoin(privateSaleDeal, eq(privateSaleDeal.id, payoutLine.privateSaleDealId))
      .where(eq(payoutLine.payoutId, payoutId))
      .orderBy(payoutLine.createdAt);
    return rows.map(({ line, dealPriceMinor, dealCommissionBps, dealCostsMinor, ...sale }) => ({
      ...rowToLine(line),
      payment:
        saleLinePaymentFacts(sale) ??
        dealLineFacts({ dealPriceMinor, dealCommissionBps, dealCostsMinor }),
    }));
  }

  async findUnlinkedCapturedPayments(legalEntityId: string): Promise<PendingPaymentRow[]> {
    const rows = await this.db
      .select({
        id: payment.id,
        amount: payment.amount,
        platformFee: payment.platformFee,
        capturedAt: payment.createdAt,
        lotId: payment.lotId,
        terms: saleSellerTerms,
        refundedPence: sql<string>`COALESCE((
          SELECT SUM(pr.amount_pence) FROM payment_refund pr
          WHERE pr.payment_id = "payment"."id" AND pr.currency = 'GBP'
        ), 0)::text`,
        hasStripePayment: sql<boolean>`(
          "payment"."stripe_charge_id" IS NOT NULL OR "payment"."stripe_payment_intent_id" IS NOT NULL
        )`,
        // The moment the money was captured, from the capture event. Without one the day its hold
        // counts from is not known, so the sale is not prepared (never guessed from the row's date).
        paidAt: sql<Date | null>`(
          SELECT min(ce.occurred_at) FROM domain_events ce
          WHERE ce.aggregate_type = 'payment' AND ce.aggregate_id = "payment"."id"::text
            AND ce.event_type = 'payment.captured'
        )`,
        receivedOn: sql<string | null>`(
          SELECT be.payload->>'receivedOn' FROM domain_events be
          WHERE be.aggregate_type = 'payment' AND be.aggregate_id = "payment"."id"::text
            AND be.event_type = 'payment.bank_transfer_recorded'
            AND be.payload->>'receivedOn' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          ORDER BY be.id DESC LIMIT 1
        )`,
        disputeOpen: paymentInLiveDispute(sql`"payment"."id"`),
      })
      .from(payment)
      .leftJoin(saleSellerTerms, eq(saleSellerTerms.paymentId, payment.id))
      .where(and(eq(payment.sellerLegalEntityId, legalEntityId), awaitingSettlement()))
      .orderBy(payment.createdAt);

    return rows.map((r) => ({
      id: r.id,
      amount: String(r.amount),
      platformFee: String(r.platformFee),
      capturedAt: r.capturedAt,
      lotId: r.lotId ?? null,
      sellerTerms: r.terms
        ? { id: r.terms.id, snapshot: sellerTermsSnapshotFromRow(r.terms) }
        : null,
      refundedPence: Number(r.refundedPence),
      method: r.hasStripePayment ? ("stripe" as const) : ("recorded_bank_transfer" as const),
      paidAt: r.paidAt ? new Date(r.paidAt) : null,
      receivedOn: r.hasStripePayment ? null : r.receivedOn,
      disputeOpen: r.disputeOpen === true,
    }));
  }

  async listLegalEntityIdsWithUnlinkedCapturedPayments(): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ legalEntityId: payment.sellerLegalEntityId })
      .from(payment)
      .where(and(isNotNull(payment.sellerLegalEntityId), awaitingSettlement()));
    return rows
      .map((r) => r.legalEntityId)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
  }

  async hasLineInUnallocatedDispute(payoutId: string): Promise<boolean> {
    const result = await this.db.execute(sql`
      SELECT 1 AS held FROM payout_line pl
      WHERE pl.payout_id = ${payoutId}
        AND pl.kind = 'sale'
        AND (
          (pl.payment_id IS NOT NULL AND ${paymentInUnallocatedDispute(sql`pl.payment_id`)})
          OR (pl.private_sale_deal_id IS NOT NULL
              AND ${dealInUnallocatedDispute(sql`pl.private_sale_deal_id`)})
        )
      LIMIT 1`);
    return (result as unknown as { rows: unknown[] }).rows.length > 0;
  }

  async hasLinePaidOutsideStripe(payoutId: string): Promise<boolean> {
    const result = await this.db.execute(sql`
      SELECT 1 AS outside FROM payout_line pl
      WHERE pl.payout_id = ${payoutId}
        AND pl.kind = 'sale'
        AND (
          EXISTS (
            SELECT 1 FROM payment p
            WHERE p.id = pl.payment_id
              AND p.status = 'captured'
              AND p.stripe_charge_id IS NULL
              AND p.stripe_payment_intent_id IS NULL
              AND p.payment_group_id IS NULL
          )
          OR ${dealPaidOutsideStripe(sql`pl.private_sale_deal_id`)}
        )
      LIMIT 1`);
    return (result as unknown as { rows: unknown[] }).rows.length > 0;
  }

  async listScheduledPayoutsAwaitingTransfer(limit = 1000): Promise<Payout[]> {
    const rows = await this.db
      .select()
      .from(payout)
      .where(
        and(
          eq(payout.status, "scheduled"),
          sql`${payout.stripeTransferId} IS NULL`,
          sql`(${payout.netAmount})::numeric > 0`,
        ),
      )
      .orderBy(desc(payout.createdAt))
      .limit(limit);
    return rows.map(rowToPayout);
  }

  async listScheduledPayoutsWithNegativeNet(limit = 1000): Promise<Payout[]> {
    const rows = await this.db
      .select()
      .from(payout)
      .where(
        and(
          eq(payout.status, "scheduled"),
          sql`${payout.stripeTransferId} IS NULL`,
          sql`(${payout.netAmount})::numeric < 0`,
        ),
      )
      .orderBy(asc(payout.createdAt))
      .limit(limit);
    return rows.map(rowToPayout);
  }

  async updateTotals(
    payoutId: string,
    totals: {
      grossAmount: string;
      platformFee: string;
      netAmount: string;
      sellerTermsTotals?: PayoutSellerTermsTotals | null;
    },
  ): Promise<Payout> {
    const [row] = await this.db
      .update(payout)
      .set({
        grossAmount: totals.grossAmount,
        platformFee: totals.platformFee,
        netAmount: totals.netAmount,
        // Left out, the totals of the sales on the payout stay as they are.
        ...(totals.sellerTermsTotals !== undefined
          ? sellerTermsTotalsColumns(totals.sellerTermsTotals)
          : {}),
      })
      .where(eq(payout.id, payoutId))
      .returning();
    if (!row) throw new Error("payout_update_totals_failed");
    return rowToPayout(row);
  }

  /**
   * Takes the refund and dispute lines held for the seller while their last payout was frozen into
   * the payout that is open now. A payout holds one line per payment and kind, so a line whose
   * payment and kind the payout already has is added to that line. A line whose sale is itself held
   * stays held with it. Call it only from the holder of the seller's slot and payout row (see
   * `findOpenPayoutPosition`); the caller works the payout's figures again. Returns the lines taken.
   */
  async takeBackHeldLines(legalEntityId: string, payoutId: string): Promise<string[]> {
    const lines = await this.rows<{ id: string; kind: string; payment_id: string | null }>(sql`
      SELECT l.id, l.kind, l.payment_id FROM payout_line l
       WHERE l.held_legal_entity_id = ${legalEntityId} AND l.payout_id IS NULL AND l.kind <> 'sale'
         AND l.held_cause IS DISTINCT FROM 'recovery'
         AND (l.payment_id IS NULL OR NOT EXISTS (
               SELECT 1 FROM payout_line s
                WHERE s.payment_id = l.payment_id AND s.kind = 'sale'
                  AND s.payout_id IS NULL AND s.held_legal_entity_id = ${legalEntityId}))
       ORDER BY l.created_at, l.id`);
    const taken: string[] = [];
    for (const line of lines) {
      const into = line.payment_id
        ? await this.rows<{ id: string }>(sql`
            SELECT id FROM payout_line
             WHERE payout_id = ${payoutId} AND payment_id = ${line.payment_id}::uuid
               AND kind = ${line.kind}`)
        : [];
      if (into[0]) {
        await this.addLineInto(line.id, into[0].id);
      } else {
        await this.db.execute(sql`
          UPDATE payout_line
             SET payout_id = ${payoutId}, held_at = NULL, held_reason = NULL, held_cause = NULL,
                 held_legal_entity_id = NULL
           WHERE id = ${line.id}`);
      }
      taken.push(line.id);
    }
    return taken;
  }

  /**
   * Adds a line's amount (and the buyer refund it answers for) to another line of the same payment
   * and kind, and removes it: a payout, or a seller's held lines, hold one line per payment and kind.
   */
  private async addLineInto(lineId: string, intoId: string): Promise<void> {
    await this.db.execute(sql`
      UPDATE payout_line k
         SET amount = k.amount + c.amount,
             buyer_refund_pence = CASE
               WHEN k.kind <> 'refund' THEN k.buyer_refund_pence
               ELSE COALESCE(k.buyer_refund_pence, round(-k.amount * 100)::bigint)
                    + COALESCE(c.buyer_refund_pence, round(-c.amount * 100)::bigint) END
        FROM payout_line c
       WHERE k.id = ${intoId} AND c.id = ${lineId}`);
    await this.db.execute(sql`DELETE FROM payout_line WHERE id = ${lineId}`);
  }

  async listHeldLineTotals(
    legalEntityId?: string,
  ): Promise<{ legalEntityId: string; lines: number; amount: string }[]> {
    const rows = await this.rows<{ legal_entity_id: string; lines: string; amount: string }>(sql`
      SELECT held_legal_entity_id AS legal_entity_id, count(*)::text AS lines,
             sum(amount)::text AS amount
        FROM payout_line
       WHERE payout_id IS NULL AND held_legal_entity_id IS NOT NULL
         ${legalEntityId ? sql`AND held_legal_entity_id = ${legalEntityId}` : sql``}
       GROUP BY held_legal_entity_id ORDER BY held_legal_entity_id`);
    return rows.map((row) => ({
      legalEntityId: row.legal_entity_id,
      lines: Number(row.lines),
      amount: Number(row.amount).toFixed(2),
    }));
  }

  async updateStatus(
    payoutId: string,
    patch: {
      status: Payout["status"];
      stripeTransferId?: string | null;
      processedAt?: Date | null;
      failureReason?: string | null;
      paidMethod?: "stripe" | "outside_stripe" | "none";
    },
  ): Promise<Payout> {
    const updateValues: {
      status: PayoutStatus;
      frozenAt: Date | null | SQL;
      stripeTransferId?: string | null;
      processedAt?: Date | null;
      failureReason?: string | null;
      paidMethod?: "stripe" | "outside_stripe" | "none";
      sendRequestedAt?: Date | null | SQL;
      sendRequeuedAt?: Date | null | SQL;
      sendRequeueCount?: number | SQL;
      sendNeedsAttentionAt?: Date | null | SQL;
    } = {
      status: patch.status as PayoutStatus,
      ...frozenAtFor(patch.status as PayoutStatus),
      ...sendClockFor(patch.status as PayoutStatus),
    };
    if (patch.paidMethod !== undefined) updateValues.paidMethod = patch.paidMethod;
    if (patch.stripeTransferId !== undefined) {
      updateValues.stripeTransferId = patch.stripeTransferId;
    }
    if (patch.processedAt !== undefined) {
      updateValues.processedAt = patch.processedAt;
    }
    if (patch.failureReason !== undefined) {
      updateValues.failureReason = patch.failureReason;
    }
    const [row] = await this.db
      .update(payout)
      .set(updateValues)
      .where(eq(payout.id, payoutId))
      .returning();
    if (!row) throw new Error("payout_update_status_failed");
    return rowToPayout(row);
  }

  async updateStatusIfCurrent(
    payoutId: string,
    expectedStatus: Payout["status"],
    patch: {
      status: Payout["status"];
      stripeTransferId?: string | null;
      processedAt?: Date | null;
      failureReason?: string | null;
      paidMethod?: "stripe" | "outside_stripe" | "none";
    },
  ): Promise<Payout | null> {
    const updateValues: {
      status: PayoutStatus;
      frozenAt: Date | null | SQL;
      stripeTransferId?: string | null;
      processedAt?: Date | null;
      failureReason?: string | null;
      paidMethod?: "stripe" | "outside_stripe" | "none";
      sendRequestedAt?: Date | null | SQL;
      sendRequeuedAt?: Date | null | SQL;
      sendRequeueCount?: number | SQL;
      sendNeedsAttentionAt?: Date | null | SQL;
    } = {
      status: patch.status as PayoutStatus,
      ...frozenAtFor(patch.status as PayoutStatus),
      ...sendClockFor(patch.status as PayoutStatus),
    };
    if (patch.paidMethod !== undefined) updateValues.paidMethod = patch.paidMethod;
    if (patch.stripeTransferId !== undefined) {
      updateValues.stripeTransferId = patch.stripeTransferId;
    }
    if (patch.processedAt !== undefined) {
      updateValues.processedAt = patch.processedAt;
    }
    if (patch.failureReason !== undefined) {
      updateValues.failureReason = patch.failureReason;
    }
    const [row] = await this.db
      .update(payout)
      .set(updateValues)
      .where(and(eq(payout.id, payoutId), eq(payout.status, expectedStatus as PayoutStatus)))
      .returning();
    return row ? rowToPayout(row) : null;
  }

  async reconcileStripeTransfer(
    payoutId: string,
    patch: ReconcileStripeTransferPatch,
  ): Promise<Payout> {
    const updateValues: {
      status: PayoutStatus;
      frozenAt: Date | null | SQL;
      stripeTransferId: string;
      stripeFee?: string;
      netAmount?: string;
      processedAt?: Date | null;
      failureReason?: string | null;
    } = {
      status: patch.status as PayoutStatus,
      ...frozenAtFor(patch.status as PayoutStatus),
      stripeTransferId: patch.stripeTransferId,
    };

    if (patch.processedAt !== undefined) updateValues.processedAt = patch.processedAt;
    if (patch.failureReason !== undefined) updateValues.failureReason = patch.failureReason;

    if (patch.stripeFee !== undefined) {
      updateValues.stripeFee = patch.stripeFee;
      updateValues.netAmount =
        sql`${payout.grossAmount} - ${payout.platformFee} - ${patch.stripeFee}` as unknown as string;
    }

    const [row] = await this.db
      .update(payout)
      .set(updateValues)
      .where(eq(payout.id, payoutId))
      .returning();
    if (!row) throw new Error("payout_reconcile_transfer_failed");
    return rowToPayout(row);
  }

  async setStatementUrl(payoutId: string, statementUrl: string): Promise<void> {
    await this.db
      .update(payout)
      .set({ statementUrl, statementGenerationError: null })
      .where(eq(payout.id, payoutId));
  }

  async setStatementGenerationError(payoutId: string, message: string): Promise<void> {
    await this.db
      .update(payout)
      .set({ statementGenerationError: message })
      .where(eq(payout.id, payoutId));
  }

  async clearStatementGenerationError(payoutId: string): Promise<void> {
    await this.db
      .update(payout)
      .set({ statementGenerationError: null })
      .where(eq(payout.id, payoutId));
  }

  async findOpenPayoutForEntity(legalEntityId: string): Promise<Payout | null> {
    const rows = await this.db
      .select()
      .from(payout)
      .where(and(eq(payout.legalEntityId, legalEntityId), payoutTakesLinesSql()))
      .orderBy(desc(payout.periodEnd))
      .limit(1);
    return rows[0] ? rowToPayout(rows[0]) : null;
  }

  async findOpenPayoutPosition(legalEntityId: string): Promise<OpenPayoutPositionRow> {
    const rows = await this.db
      .select({
        row: payout,
        outsideApproved: sql<boolean>`EXISTS (
          SELECT 1 FROM payout_approval pa
          WHERE pa.payout_id = "payout"."id" AND pa.kind = 'payment' AND pa.method = 'outside_stripe'
            AND pa.approved_at IS NOT NULL AND pa.withdrawn_at IS NULL AND pa.consumed_at IS NULL
        )`,
      })
      .from(payout)
      .where(and(eq(payout.legalEntityId, legalEntityId), eq(payout.status, "scheduled")))
      .orderBy(asc(payout.createdAt), asc(payout.id))
      .for("update", { of: payout });
    const facts = rows.map((r) => ({
      payoutId: r.row.id,
      status: "scheduled" as const,
      failureReason: r.row.failureReason ?? null,
      outsideStripeApproved: r.outsideApproved === true,
    }));
    const position = openPayoutPosition(facts);
    const byId = new Map(rows.map((r) => [r.row.id, rowToPayout(r.row)]));
    const payoutOf = (id: string): Payout => {
      const found = byId.get(id);
      if (!found) throw new Error("payout_position_inconsistent");
      return found;
    };
    switch (position.state) {
      case "none":
        return { state: "none" };
      case "open":
        return { state: "open", payout: payoutOf(position.payoutId) };
      case "frozen":
        return { state: "frozen", payout: payoutOf(position.payoutId) };
      case "needs_combining":
        return {
          state: "needs_combining",
          payouts: position.payoutIds.map(payoutOf),
          takingLines: facts.filter((f) => !isFrozen(f)).map((f) => f.payoutId),
        };
    }
  }

  async listLegalEntityIdsWithHeldLines(): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ legalEntityId: payoutLine.heldLegalEntityId })
      .from(payoutLine)
      .where(
        and(
          isNull(payoutLine.payoutId),
          isNotNull(payoutLine.heldLegalEntityId),
          // A reversal held for finance to match waits for a decision and never opens a payout.
          sql`${payoutLine.heldCause} IS DISTINCT FROM 'recovery'`,
        ),
      );
    return rows.flatMap((row) => (row.legalEntityId ? [row.legalEntityId] : []));
  }

  async hasHeldLines(legalEntityId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: payoutLine.id })
      .from(payoutLine)
      .where(
        and(
          isNull(payoutLine.payoutId),
          eq(payoutLine.heldLegalEntityId, legalEntityId),
          sql`${payoutLine.heldCause} IS DISTINCT FROM 'recovery'`,
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async sumSellerTermsOfPayout(payoutId: string): Promise<PayoutSellerTermsTotals | null> {
    const result = await this.db.execute<{
      lines: string;
      hammer: string | null;
      commission: string | null;
      vat: string | null;
    }>(sql`
      SELECT count(*)::text AS lines,
             sum(s.hammer_pence)::text AS hammer,
             sum(s.commission_pence)::text AS commission,
             sum(s.commission_vat_pence)::text AS vat
        FROM payout_line l
        JOIN sale_seller_terms s ON s.id = l.seller_terms_id
       WHERE l.payout_id = ${payoutId} AND l.kind = 'sale'`);
    const row = result.rows[0];
    if (!row || Number(row.lines) === 0) return null;
    const money = (pence: string | null) => minorUnitsToMoneyString(BigInt(pence ?? "0"));
    return {
      hammer: money(row.hammer),
      commission: money(row.commission),
      commissionVat: money(row.vat),
    };
  }

  async lockOpenPayoutSlot(legalEntityId: string): Promise<void> {
    await this.db.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`payout_open:${legalEntityId}`}))`,
    );
  }

  async extendPeriodEnd(payoutId: string, periodEnd: Date): Promise<void> {
    await this.db
      .update(payout)
      .set({ periodEnd: sql`greatest(${payout.periodEnd}, ${periodEnd})` })
      .where(eq(payout.id, payoutId));
  }

  async holdLine(input: HoldLineInput): Promise<boolean> {
    // One held line per seller, payment and kind, as a payout holds one per payment and kind: a
    // second charge of the same kind is added to it, and a repeated event adds nothing.
    const result = await this.db.execute(sql`
      INSERT INTO payout_line
        (payout_id, payment_id, amount, kind, created_by_user_id, note, source_event_id,
         buyer_refund_pence, held_at, held_reason, held_cause, held_legal_entity_id)
      VALUES
        (NULL, ${input.paymentId}, ${input.amount}, ${input.kind}, NULL, ${input.note},
         ${input.sourceEventId ?? null}, ${input.buyerRefundPence ?? null}, now(), ${input.reason},
         ${input.cause}, ${input.legalEntityId})
      ON CONFLICT (held_legal_entity_id, payment_id, kind) WHERE payout_id IS NULL AND payment_id IS NOT NULL
      DO UPDATE SET
        amount = payout_line.amount + EXCLUDED.amount,
        buyer_refund_pence = CASE
          WHEN EXCLUDED.buyer_refund_pence IS NULL THEN payout_line.buyer_refund_pence
          ELSE COALESCE(payout_line.buyer_refund_pence, round(-payout_line.amount * 100)::bigint)
               + EXCLUDED.buyer_refund_pence END,
        source_event_id = EXCLUDED.source_event_id
      WHERE payout_line.source_event_id IS DISTINCT FROM EXCLUDED.source_event_id
      RETURNING id`);
    return (result as unknown as { rows: unknown[] }).rows.length > 0;
  }

  async joinHeldLinesToPayout(legalEntityId: string, payoutId: string): Promise<number> {
    let joined = 0;
    // A held sale joins once its dispute and buyer refund are closed, with every line held for the
    // same payment: they net with it.
    const sales = await this.rows<{ payment_id: string | null }>(sql`
      SELECT l.payment_id FROM payout_line l
       WHERE l.held_legal_entity_id = ${legalEntityId} AND l.payout_id IS NULL AND l.kind = 'sale'
         AND NOT ${lineHasLiveTransferSql(sql`l.id`)}
         AND (l.payment_id IS NULL
              OR (NOT ${paymentInLiveDispute(sql`l.payment_id`)}
                  AND NOT ${paymentRefundInFlight(sql`l.payment_id`)}))`);
    for (const sale of sales) {
      if (sale.payment_id) {
        joined += (
          await this.joinHeldLinesOfPayment({
            legalEntityId,
            paymentId: sale.payment_id,
            payoutId,
          })
        ).length;
      } else {
        // A private-sale deal's line has no payment of its own.
        joined += (
          await this.rows(sql`
            UPDATE payout_line
               SET payout_id = ${payoutId}, held_at = NULL, held_reason = NULL, held_cause = NULL,
                   held_legal_entity_id = NULL
             WHERE held_legal_entity_id = ${legalEntityId} AND payout_id IS NULL
               AND kind = 'sale' AND payment_id IS NULL
               AND NOT ${lineHasLiveTransferSql(sql`payout_line.id`)}
            RETURNING id`)
        ).length;
      }
    }
    // Every other held line joins at once, unless the sale it belongs to is still held.
    joined += (
      await this.rows(sql`
        UPDATE payout_line l
           SET payout_id = ${payoutId}, held_at = NULL, held_reason = NULL, held_cause = NULL,
               held_legal_entity_id = NULL
         WHERE l.held_legal_entity_id = ${legalEntityId} AND l.payout_id IS NULL AND l.kind <> 'sale'
           AND l.held_cause IS DISTINCT FROM 'recovery'
           AND (l.payment_id IS NULL OR NOT EXISTS (
                 SELECT 1 FROM payout_line s
                  WHERE s.payment_id = l.payment_id AND s.kind = 'sale'
                    AND s.payout_id IS NULL AND s.held_legal_entity_id = ${legalEntityId}))
        RETURNING l.id`)
    ).length;
    return joined;
  }

  /** Runs a statement and returns its rows. */
  private async rows<T = Record<string, unknown>>(query: SQL): Promise<T[]> {
    const result = await this.db.execute(query);
    return (result as unknown as { rows: T[] }).rows;
  }

  async findLineLocation(lineId: string): Promise<PayoutLineLocationRow | null> {
    const [row] = await this.rows<{
      id: string;
      kind: string;
      payment_id: string | null;
      payout_id: string | null;
      held_legal_entity_id: string | null;
      held_cause: "dispute" | "refund" | "staff" | "recovery" | null;
      legal_entity_id: string;
    }>(sql`
      SELECT l.id, l.kind, l.payment_id, l.payout_id, l.held_legal_entity_id, l.held_cause,
             COALESCE(p.legal_entity_id, l.held_legal_entity_id) AS legal_entity_id
        FROM payout_line l LEFT JOIN payout p ON p.id = l.payout_id
       WHERE l.id = ${lineId}`);
    return row
      ? {
          id: row.id,
          kind: row.kind as PayoutLineKind,
          paymentId: row.payment_id,
          payoutId: row.payout_id,
          heldLegalEntityId: row.held_legal_entity_id,
          heldCause: row.held_cause,
          legalEntityId: row.legal_entity_id,
        }
      : null;
  }

  async findPayoutFreezeFacts(payoutId: string): Promise<PayoutFreezeRow | null> {
    const [row] = await this.db
      .select({
        row: payout,
        outsideApproved: sql<boolean>`EXISTS (
          SELECT 1 FROM payout_approval pa
          WHERE pa.payout_id = "payout"."id" AND pa.kind = 'payment' AND pa.method = 'outside_stripe'
            AND pa.approved_at IS NOT NULL AND pa.withdrawn_at IS NULL AND pa.consumed_at IS NULL
        )`,
      })
      .from(payout)
      .where(eq(payout.id, payoutId))
      .limit(1)
      .for("update", { of: payout });
    if (!row) return null;
    return {
      payoutId: row.row.id,
      legalEntityId: row.row.legalEntityId,
      status: row.row.status as PayoutStatus,
      failureReason: row.row.failureReason ?? null,
      outsideStripeApproved: row.outsideApproved === true,
      netAmount: String(row.row.netAmount),
    };
  }

  async hasLineTransfers(payoutId: string): Promise<boolean> {
    const rows = await this.rows(sql`
      SELECT 1 FROM payout WHERE id = ${payoutId}::uuid AND send_requested_at IS NOT NULL
      UNION ALL
      SELECT 1 FROM payout_disbursement
       WHERE payout_id = ${payoutId}::uuid AND method = 'stripe' AND NOT legacy AND voided_at IS NULL
       LIMIT 1`);
    return rows.length > 0;
  }

  async listDisbursementsOfPayout(payoutId: string): Promise<PayoutDisbursementRow[]> {
    const rows = await this.rows<{
      id: string;
      method: "stripe" | "outside_stripe";
      line_id: string | null;
      status: PayoutDisbursementRow["status"];
      amount_minor: string;
    }>(sql`
      SELECT id, method, line_id, status, amount_minor::text AS amount_minor
        FROM payout_disbursement WHERE payout_id = ${payoutId} AND voided_at IS NULL`);
    return rows.map((row) => ({
      id: row.id,
      method: row.method,
      lineId: row.line_id,
      status: row.status,
      amountMinor: Number(row.amount_minor),
    }));
  }

  async sumReversedOfPayout(payoutId: string): Promise<number> {
    const [row] = await this.rows<{ total: string }>(sql`
      SELECT COALESCE(sum(reversed_amount_minor), 0)::text AS total
        FROM payout_disbursement
       WHERE payout_id = ${payoutId} AND method = 'stripe' AND voided_at IS NULL`);
    return Number(row?.total ?? 0);
  }

  async findPaymentOpenFacts(paymentId: string): Promise<PaymentOpenFacts> {
    const [row] = await this.rows<{ open: boolean; lost: boolean; refund: boolean }>(sql`
      SELECT ${paymentInLiveDispute(sql`${paymentId}::uuid`)} AS open,
             EXISTS (SELECT 1 FROM dispute_case_candidate dcc
                      JOIN dispute_case dc ON dc.id = dcc.case_id
                     WHERE dcc.payment_id = ${paymentId}::uuid AND dc.status = 'lost') AS lost,
             ${paymentRefundInFlight(sql`${paymentId}::uuid`)} AS refund`);
    return {
      disputeOpen: row?.open === true,
      disputeLost: row?.lost === true,
      refundOpen: row?.refund === true,
    };
  }

  async hasHeldSaleLine(legalEntityId: string, paymentId: string): Promise<boolean> {
    return (
      (
        await this.rows(sql`
          SELECT 1 FROM payout_line
           WHERE held_legal_entity_id = ${legalEntityId} AND payout_id IS NULL
             AND payment_id = ${paymentId}::uuid AND kind = 'sale' LIMIT 1`)
      ).length > 0
    );
  }

  async holdLinesOfPayment(input: {
    payoutId: string;
    paymentId: string;
    legalEntityId: string;
    cause: "dispute" | "refund" | "staff";
    reason: string;
  }): Promise<string[]> {
    const lines = await this.rows<{ id: string; kind: string }>(sql`
      SELECT id, kind FROM payout_line
       WHERE payout_id = ${input.payoutId} AND payment_id = ${input.paymentId}::uuid
       ORDER BY (kind = 'sale') DESC, created_at, id`);
    const moved: string[] = [];
    for (const line of lines) {
      const into =
        line.kind === "sale"
          ? []
          : await this.rows<{ id: string }>(sql`
              SELECT id FROM payout_line
               WHERE held_legal_entity_id = ${input.legalEntityId} AND payout_id IS NULL
                 AND payment_id = ${input.paymentId}::uuid AND kind = ${line.kind}`);
      if (into[0]) {
        // The seller already has this kind held for the payment: this line is added to it.
        await this.addLineInto(line.id, into[0].id);
      } else {
        await this.db.execute(sql`
          UPDATE payout_line
             SET payout_id = NULL, held_at = now(), held_reason = ${input.reason},
                 held_cause = ${input.cause}, held_legal_entity_id = ${input.legalEntityId}
           WHERE id = ${line.id}`);
      }
      moved.push(line.id);
    }
    return moved;
  }

  async joinHeldLinesOfPayment(input: {
    legalEntityId: string;
    paymentId: string;
    payoutId: string;
  }): Promise<string[]> {
    const lines = await this.rows<{ id: string; kind: string }>(sql`
      SELECT id, kind FROM payout_line
       WHERE held_legal_entity_id = ${input.legalEntityId} AND payout_id IS NULL
         AND payment_id = ${input.paymentId}::uuid
       ORDER BY (kind = 'sale') DESC, created_at, id`);
    // A lot with a transfer that exists or may exist never rejoins, with the lines that net with it.
    for (const line of lines) {
      if (line.kind !== "sale") continue;
      const [live] = await this.rows(
        sql`SELECT 1 AS live WHERE ${lineHasLiveTransferSql(sql`${line.id}::uuid`)}`,
      );
      if (live) return [];
    }
    const joined: string[] = [];
    for (const line of lines) {
      const into =
        line.kind === "sale"
          ? []
          : await this.rows<{ id: string }>(sql`
              SELECT id FROM payout_line
               WHERE payout_id = ${input.payoutId} AND payment_id = ${input.paymentId}::uuid
                 AND kind = ${line.kind}`);
      if (into[0]) {
        await this.addLineInto(line.id, into[0].id);
      } else {
        await this.db.execute(sql`
          UPDATE payout_line
             SET payout_id = ${input.payoutId}, held_at = NULL, held_reason = NULL,
                 held_cause = NULL, held_legal_entity_id = NULL
           WHERE id = ${line.id}`);
      }
      joined.push(line.id);
    }
    return joined;
  }

  async lockOpenPayoutsForEntities(legalEntityIds: readonly string[]): Promise<void> {
    if (legalEntityIds.length === 0) return;
    // The order every path takes: the payments (the caller holds them), then each seller's payout
    // slot in sorted legal entity order, then the payout rows in that order. A run takes a seller's
    // slot before their payout, so a group refund or dispute that took payouts without slots could
    // wait for a run's slot while holding the payout the run wants.
    for (const id of [...new Set(legalEntityIds)].sort()) await this.lockOpenPayoutSlot(id);
    // Rows are locked in the order they are returned, so the sort is the lock order.
    await this.db
      .select({ id: payout.id })
      .from(payout)
      .where(and(inArray(payout.legalEntityId, [...legalEntityIds]), payoutTakesLinesSql()))
      .orderBy(asc(payout.legalEntityId), asc(payout.id))
      .for("update");
  }

  async findLineIdBySourceEvent(sourceEventId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: payoutLine.id })
      .from(payoutLine)
      .where(eq(payoutLine.sourceEventId, sourceEventId))
      .limit(1);
    return row?.id ?? null;
  }

  async lineExistsForSourceEvent(sourceEventId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: payoutLine.id })
      .from(payoutLine)
      .where(eq(payoutLine.sourceEventId, sourceEventId))
      .limit(1);
    return rows.length > 0;
  }

  async sumRefundLineCentsForPayment(paymentId: string): Promise<number> {
    // A sale on no payout owes the seller nothing back, so the seller's side has dealt with every
    // buyer refund recorded for it. Once it is paid out, the refund lines say what they answered for.
    const result = await this.db.execute<{ total: string }>(sql`
      SELECT (CASE
        WHEN EXISTS (
          SELECT 1 FROM payout_line pl WHERE pl.payment_id = ${paymentId} AND pl.kind = 'sale'
        ) THEN ${refundLinesAnsweredSql(sql`${paymentId}::uuid`)}
        ELSE COALESCE((
          SELECT SUM(pr.amount_pence) FROM payment_refund pr
          WHERE pr.payment_id = ${paymentId} AND pr.currency = 'GBP'
        ), 0)
      END)::text AS total
    `);
    return Number(result.rows[0]?.total ?? "0");
  }

  async findSellerClawbackFacts(paymentId: string): Promise<SellerClawbackFacts> {
    // The subqueries name the payment row in full: in a select list a bare column is ambiguous.
    const [row] = await this.db
      .select({
        paymentAmount: payment.amount,
        saleLineId: sql<string | null>`(
          SELECT pl.id FROM payout_line pl
          WHERE pl.payment_id = "payment"."id" AND pl.kind = 'sale' LIMIT 1
        )`,
        sellerNetPence: sql<string | null>`(
          SELECT sst.seller_net_pence::text FROM payout_line pl
          JOIN sale_seller_terms sst ON sst.id = pl.seller_terms_id
          WHERE pl.payment_id = "payment"."id" AND pl.kind = 'sale' LIMIT 1
        )`,
        // Every line with its sign: a charge takes money back, and a credit (the run's true-up of
        // a charge made in full, or a failed refund given back) cancels part of one.
        clawedBackPence: sql<string>`COALESCE((
          SELECT SUM(round(-pl.amount * 100)) FROM payout_line pl
          WHERE pl.payment_id = "payment"."id" AND pl.kind = 'refund'
        ), 0)::text`,
        buyerRefundAnsweredPence: sql<string>`(${refundLinesAnsweredSql(sql`"payment"."id"`)})::text`,
      })
      .from(payment)
      .where(eq(payment.id, paymentId))
      .limit(1);
    if (!row) throw new Error(`payment ${paymentId} not found`);
    const paidOut: SellerClawbackFacts["paidOut"] =
      row.saleLineId === null
        ? { kind: "not_paid_out" }
        : row.sellerNetPence === null
          ? { kind: "old_rule" }
          : { kind: "snapshot", sellerNetPence: Number(row.sellerNetPence) };
    return {
      paymentPence: Math.round(Number.parseFloat(String(row.paymentAmount)) * 100),
      paidOut,
      clawedBackPence: Number(row.clawedBackPence),
      buyerRefundAnsweredPence: Number(row.buyerRefundAnsweredPence),
    };
  }

  async findLineForPaymentAndKind(
    payoutId: string,
    paymentId: string,
    kind: PayoutLineKind,
  ): Promise<PayoutLine | null> {
    const rows = await this.db
      .select()
      .from(payoutLine)
      .where(
        and(
          eq(payoutLine.payoutId, payoutId),
          eq(payoutLine.paymentId, paymentId),
          eq(payoutLine.kind, kind),
        ),
      )
      .limit(1);
    return rows[0] ? rowToLine(rows[0]) : null;
  }

  async updateLineAmount(
    lineId: string,
    amount: string,
    sourceEventId?: string | null,
    buyerRefundPence?: number | null,
  ): Promise<PayoutLine> {
    const [row] = await this.db
      .update(payoutLine)
      .set({
        amount,
        ...(sourceEventId !== undefined ? { sourceEventId } : {}),
        ...(buyerRefundPence !== undefined ? { buyerRefundPence } : {}),
      })
      .where(eq(payoutLine.id, lineId))
      .returning();
    if (!row) throw new Error("payout_line_update_failed");
    return rowToLine(row);
  }

  async countCreatedAtByDay(rangeStart: Date): Promise<Map<string, number>> {
    return queryCreatedAtDailyCounts(this.db, payout, payout.createdAt, rangeStart);
  }
}
