import type { Database } from "@auction/db";
import { type SQL, sql } from "drizzle-orm";
import type {
  IPayoutSendRepository,
  NewPendingDisbursement,
  SendDisbursement,
  SendDisbursementStatus,
  SettleDisbursementPatch,
} from "../interfaces/payout-send.repository.js";
import {
  sendIdleBeforeSql,
  sendLastActivitySql,
  sendStalledSql,
} from "./payout-send-activity.sql.js";

type Row = {
  id: string;
  payout_id: string;
  line_id: string | null;
  status: SendDisbursementStatus;
  amount_minor: string;
  currency: string;
  attempt: number;
  idempotency_key: string | null;
  stripe_transfer_id: string | null;
  source_charge_id: string | null;
  failure_reason: string | null;
  legacy: boolean;
  stripe_confirmed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

const COLUMNS = sql`id, payout_id, line_id, status, amount_minor::text AS amount_minor, currency, attempt,
  idempotency_key, stripe_transfer_id, source_charge_id, failure_reason, legacy,
  stripe_confirmed_at, created_at, updated_at`;

const toDisbursement = (row: Row): SendDisbursement => ({
  id: row.id,
  payoutId: row.payout_id,
  lineId: row.line_id,
  status: row.status,
  amountMinor: Number(row.amount_minor),
  currency: row.currency,
  attempt: row.attempt,
  idempotencyKey: row.idempotency_key,
  stripeTransferId: row.stripe_transfer_id,
  sourceChargeId: row.source_charge_id,
  failureReason: row.failure_reason,
  legacy: row.legacy,
  stripeConfirmedAt: row.stripe_confirmed_at ? new Date(row.stripe_confirmed_at) : null,
  createdAt: new Date(row.created_at),
  updatedAt: new Date(row.updated_at),
});

/** The Stripe transfers of seller payouts and what funds them (migrations 0426 and 0432). */
export class DrizzlePayoutSendRepository implements IPayoutSendRepository {
  constructor(private readonly db: Database) {}

  private async rows<T>(query: SQL): Promise<T[]> {
    const result = await this.db.execute(query);
    return (result as unknown as { rows: T[] }).rows;
  }

  async listStripeDisbursements(payoutId: string): Promise<SendDisbursement[]> {
    const rows = await this.rows<Row>(sql`
      SELECT ${COLUMNS} FROM payout_disbursement
       WHERE payout_id = ${payoutId} AND method = 'stripe' AND voided_at IS NULL
       ORDER BY created_at, id`);
    return rows.map(toDisbursement);
  }

  async findDisbursement(disbursementId: string): Promise<SendDisbursement | null> {
    const [row] = await this.rows<Row>(sql`
      SELECT ${COLUMNS} FROM payout_disbursement
       WHERE id = ${disbursementId}::uuid AND method = 'stripe'`);
    return row ? toDisbursement(row) : null;
  }

  async findDisbursementByTransferId(stripeTransferId: string): Promise<SendDisbursement | null> {
    const [row] = await this.rows<Row>(sql`
      SELECT ${COLUMNS} FROM payout_disbursement
       WHERE stripe_transfer_id = ${stripeTransferId} AND method = 'stripe'`);
    return row ? toDisbursement(row) : null;
  }

  async insertPendingDisbursement(input: NewPendingDisbursement): Promise<SendDisbursement | null> {
    // Any unique clash (the key, or a live transfer already on the line) adds nothing.
    const [inserted] = await this.rows<Row>(sql`
      INSERT INTO payout_disbursement
        (payout_id, method, status, line_id, amount_minor, attempt, idempotency_key, source_charge_id)
      VALUES (${input.payoutId}, 'stripe', 'pending', ${input.lineId}, ${input.amountMinor},
              ${input.attempt}, ${input.idempotencyKey}, ${input.sourceChargeId})
      ON CONFLICT DO NOTHING
      RETURNING ${COLUMNS}`);
    if (inserted) return toDisbursement(inserted);
    const [existing] = await this.rows<Row>(sql`
      SELECT ${COLUMNS} FROM payout_disbursement WHERE idempotency_key = ${input.idempotencyKey}`);
    return existing ? toDisbursement(existing) : null;
  }

  async settleDisbursement(
    disbursementId: string,
    from: ReadonlyArray<SendDisbursementStatus>,
    patch: SettleDisbursementPatch,
  ): Promise<SendDisbursement | null> {
    const allowed = sql.join(
      from.map((status) => sql`${status}`),
      sql`, `,
    );
    const [row] = await this.rows<Row>(sql`
      UPDATE payout_disbursement SET
        status = ${patch.status},
        stripe_transfer_id = ${patch.stripeTransferId === undefined ? sql`stripe_transfer_id` : patch.stripeTransferId},
        failure_reason = ${patch.failureReason === undefined ? sql`failure_reason` : patch.failureReason},
        stripe_confirmed_at = ${patch.confirmedAt === undefined ? sql`stripe_confirmed_at` : patch.confirmedAt},
        updated_at = now()
       WHERE id = ${disbursementId}::uuid AND method = 'stripe' AND status IN (${allowed})
       RETURNING ${COLUMNS}`);
    return row ? toDisbursement(row) : null;
  }

  async confirmDisbursement(disbursementId: string, at: Date): Promise<boolean> {
    const rows = await this.rows<{ id: string }>(sql`
      UPDATE payout_disbursement SET stripe_confirmed_at = ${at}, updated_at = now()
       WHERE id = ${disbursementId}::uuid AND method = 'stripe' AND status = 'created'
         AND stripe_confirmed_at IS NULL
       RETURNING id`);
    return rows.length > 0;
  }

  async sumLiveTransfersByCharge(chargeIds: ReadonlyArray<string>): Promise<Map<string, number>> {
    const totals = new Map<string, number>();
    if (chargeIds.length === 0) return totals;
    const list = sql.join(
      chargeIds.map((id) => sql`${id}`),
      sql`, `,
    );
    const rows = await this.rows<{ charge: string; total: string }>(sql`
      SELECT source_charge_id AS charge, sum(amount_minor)::text AS total
        FROM payout_disbursement
       WHERE method = 'stripe' AND voided_at IS NULL AND source_charge_id IN (${list})
         AND status IN ('pending', 'created', 'outcome_unknown')
       GROUP BY source_charge_id`);
    for (const row of rows) totals.set(row.charge, Number(row.total));
    return totals;
  }

  async findChargeIdsOfPayments(paymentIds: ReadonlyArray<string>): Promise<Map<string, string>> {
    const charges = new Map<string, string>();
    if (paymentIds.length === 0) return charges;
    const list = sql.join(
      paymentIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const rows = await this.rows<{ id: string; charge: string | null }>(sql`
      SELECT p.id, COALESCE(NULLIF(p.stripe_charge_id, ''), NULLIF(pg.stripe_charge_id, '')) AS charge
        FROM payment p LEFT JOIN payment_group pg ON pg.id = p.payment_group_id
       WHERE p.id IN (${list})`);
    for (const row of rows) if (row.charge) charges.set(row.id, row.charge);
    return charges;
  }

  async findLotLabelsOfPayments(paymentIds: ReadonlyArray<string>): Promise<Map<string, string>> {
    const labels = new Map<string, string>();
    if (paymentIds.length === 0) return labels;
    const list = sql.join(
      paymentIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const rows = await this.rows<{ id: string; lot_number: number | null }>(sql`
      SELECT p.id, l.lot_number FROM payment p JOIN lot l ON l.id = p.lot_id WHERE p.id IN (${list})`);
    for (const row of rows)
      if (row.lot_number !== null) labels.set(row.id, `lot ${row.lot_number}`);
    return labels;
  }

  async listApprovedLineIds(payoutId: string): Promise<Set<string>> {
    const rows = await this.rows<{ line_id: string }>(sql`
      SELECT line_id FROM payout_approval
       WHERE payout_id = ${payoutId}::uuid AND kind = 'adjustment' AND line_id IS NOT NULL
         AND approved_at IS NOT NULL AND withdrawn_at IS NULL`);
    return new Set(rows.map((row) => row.line_id));
  }

  async findSendRequestedAt(payoutId: string): Promise<Date | null> {
    const [row] = await this.rows<{ at: Date | string | null }>(
      sql`SELECT send_requested_at AS at FROM payout WHERE id = ${payoutId}::uuid`,
    );
    return row?.at ? new Date(row.at) : null;
  }

  async listUnresolvedDisbursements(
    pendingBefore: Date,
    limit: number,
  ): Promise<SendDisbursement[]> {
    const rows = await this.rows<Row>(sql`
      SELECT ${COLUMNS} FROM payout_disbursement
       WHERE method = 'stripe' AND voided_at IS NULL AND NOT legacy
         AND (status = 'outcome_unknown' OR (status = 'pending' AND created_at < ${pendingBefore}))
       ORDER BY created_at, id
       LIMIT ${limit}`);
    return rows.map(toDisbursement);
  }

  async listStalledSends(
    olderThan: Date,
    limit: number,
  ): Promise<Array<{ id: string; requeueCount: number; lastActivityAt: Date }>> {
    const rows = await this.rows<{ id: string; count: number; at: Date | string }>(sql`
      SELECT s.id, s.count, s.at FROM (
        SELECT p.id, p.send_requeue_count AS count,
               ${sendLastActivitySql(sql`p`)} AS at
          FROM payout p WHERE ${sendIdleBeforeSql(sql`p`, sql`${olderThan}`)}) s
       ORDER BY s.at
       LIMIT ${limit}`);
    return rows.map((row) => ({
      id: row.id,
      requeueCount: Number(row.count),
      lastActivityAt: new Date(row.at),
    }));
  }

  async isSendStalled(payoutId: string): Promise<boolean> {
    const [row] = await this.rows<{ stalled: boolean }>(sql`
      SELECT ${sendStalledSql(sql`p`)} AS stalled FROM payout p WHERE p.id = ${payoutId}::uuid`);
    return row?.stalled === true;
  }

  async markSendRequeued(payoutId: string): Promise<void> {
    await this.db.execute(sql`
      UPDATE payout SET send_requeued_at = now(), send_requeue_count = send_requeue_count + 1
       WHERE id = ${payoutId}::uuid AND status = 'sending'`);
  }

  async markSendNeedsAttention(payoutId: string): Promise<void> {
    await this.db.execute(sql`
      UPDATE payout SET send_needs_attention_at = COALESCE(send_needs_attention_at, now())
       WHERE id = ${payoutId}::uuid AND status = 'sending'`);
  }

  async startNewSendRound(payoutId: string): Promise<void> {
    await this.db.execute(sql`
      UPDATE payout
         SET send_requested_at = now(), send_requeued_at = NULL, send_requeue_count = 0,
             send_needs_attention_at = NULL
       WHERE id = ${payoutId}::uuid AND status = 'sending'`);
  }
}
