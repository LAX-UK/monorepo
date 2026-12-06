import type { Database } from "@auction/db";
import { type SQL, sql } from "drizzle-orm";
import type {
  IPayoutRecoveryRepository,
  RecordRecoveryInput,
  RecordReversalInput,
  ReserveReversalInput,
  ReversalRequestRow,
  TransferDisbursementRow,
  TransferReversalFacts,
} from "../interfaces/payout-recovery.repository.js";

type DisbursementSqlRow = {
  id: string;
  payout_id: string;
  legal_entity_id: string;
  amount_minor: string;
  reversed_amount_minor: string;
};

type RequestSqlRow = {
  id: string;
  disbursement_id: string;
  amount_minor: string;
  requested_by_user_id: string;
  idempotency_key: string;
  status: ReversalRequestRow["status"];
};

const toRequest = (row: RequestSqlRow): ReversalRequestRow => ({
  id: row.id,
  disbursementId: row.disbursement_id,
  amountMinor: Number(row.amount_minor),
  requestedByUserId: row.requested_by_user_id,
  idempotencyKey: row.idempotency_key,
  status: row.status,
});

const toRow = (row: DisbursementSqlRow): TransferDisbursementRow => ({
  id: row.id,
  payoutId: row.payout_id,
  legalEntityId: row.legal_entity_id,
  amountMinor: Number(row.amount_minor),
  reversedMinor: Number(row.reversed_amount_minor),
});

/** The records of Stripe transfer reversals and of money recovered from sellers (migration 0431). */
export class DrizzlePayoutRecoveryRepository implements IPayoutRecoveryRepository {
  constructor(private readonly db: Database) {}

  private async rows<T>(query: SQL): Promise<T[]> {
    const result = await this.db.execute(query);
    return (result as unknown as { rows: T[] }).rows;
  }

  async findTransferDisbursement(
    stripeTransferId: string,
  ): Promise<TransferDisbursementRow | null> {
    const [row] = await this.rows<DisbursementSqlRow>(sql`
      SELECT d.id, d.payout_id, p.legal_entity_id, d.amount_minor::text AS amount_minor,
             d.reversed_amount_minor::text AS reversed_amount_minor
        FROM payout_disbursement d JOIN payout p ON p.id = d.payout_id
       WHERE d.stripe_transfer_id = ${stripeTransferId} AND d.method = 'stripe'`);
    return row ? toRow(row) : null;
  }

  async ensureLegacyTransferDisbursement(input: {
    payoutId: string;
    stripeTransferId: string;
    amountMinor: number;
  }): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO payout_disbursement
        (payout_id, method, status, amount_minor, stripe_transfer_id, legacy)
      VALUES (${input.payoutId}, 'stripe', 'created', ${input.amountMinor}, ${input.stripeTransferId}, true)
      ON CONFLICT DO NOTHING`);
  }

  async lockTransferDisbursement(disbursementId: string): Promise<TransferDisbursementRow | null> {
    const [row] = await this.rows<DisbursementSqlRow>(sql`
      SELECT d.id, d.payout_id, p.legal_entity_id, d.amount_minor::text AS amount_minor,
             d.reversed_amount_minor::text AS reversed_amount_minor
        FROM payout_disbursement d JOIN payout p ON p.id = d.payout_id
       WHERE d.id = ${disbursementId}
         FOR UPDATE OF d`);
    return row ? toRow(row) : null;
  }

  async findRecordedReversalIds(reversalIds: readonly string[]): Promise<Set<string>> {
    if (reversalIds.length === 0) return new Set();
    const rows = await this.rows<{ stripe_reversal_id: string }>(sql`
      SELECT stripe_reversal_id FROM payout_disbursement_reversal
       WHERE stripe_reversal_id IN (${sql.join(
         reversalIds.map((id) => sql`${id}`),
         sql`, `,
       )})`);
    return new Set(rows.map((row) => row.stripe_reversal_id));
  }

  async recordReversal(input: RecordReversalInput): Promise<boolean> {
    const rows = await this.rows<{ id: string }>(sql`
      INSERT INTO payout_disbursement_reversal
        (disbursement_id, stripe_reversal_id, amount_minor, stripe_event_id, requested_by_user_id,
         legacy)
      VALUES (${input.disbursementId}, ${input.stripeReversalId}, ${input.amountMinor},
              ${input.stripeEventId ?? null}, ${input.requestedByUserId ?? null},
              ${input.legacy ?? false})
      ON CONFLICT (stripe_reversal_id) DO NOTHING
      RETURNING id`);
    return rows.length > 0;
  }

  async addReversedAmount(disbursementId: string, amountMinor: number): Promise<void> {
    await this.db.execute(sql`
      UPDATE payout_disbursement
         SET reversed_amount_minor = reversed_amount_minor + ${amountMinor}, updated_at = now()
       WHERE id = ${disbursementId}`);
  }

  async listTransferFactsOfPayout(payoutId: string): Promise<TransferReversalFacts[]> {
    const rows = await this.rows<{ amount_minor: string; reversed_amount_minor: string }>(sql`
      SELECT amount_minor::text AS amount_minor, reversed_amount_minor::text AS reversed_amount_minor
        FROM payout_disbursement
       WHERE payout_id = ${payoutId} AND method = 'stripe' AND status = 'created'
         AND voided_at IS NULL`);
    return rows.map((row) => ({
      amountMinor: Number(row.amount_minor),
      reversedMinor: Number(row.reversed_amount_minor),
    }));
  }

  async recordRecovery(input: RecordRecoveryInput): Promise<string | null> {
    const rows = await this.rows<{ id: string }>(sql`
      INSERT INTO payout_recovery
        (legal_entity_id, payout_id, amount_minor, received_on, method, method_other, reference,
         note, recorded_by_user_id)
      VALUES (${input.legalEntityId}, ${input.payoutId}, ${input.amountMinor}, ${input.receivedOn},
              ${input.method}, ${input.methodOther}, ${input.reference}, ${input.note},
              ${input.recordedByUserId})
      ON CONFLICT (legal_entity_id, lower(reference)) DO NOTHING
      RETURNING id`);
    return rows[0]?.id ?? null;
  }

  async sumRecordedReversals(disbursementId: string): Promise<number> {
    const [row] = await this.rows<{ total: string }>(sql`
      SELECT COALESCE(sum(amount_minor), 0)::text AS total
        FROM payout_disbursement_reversal WHERE disbursement_id = ${disbursementId}`);
    return Number(row?.total ?? 0);
  }

  private async requestsForKey(idempotencyKey: string): Promise<RequestSqlRow[]> {
    return await this.rows<RequestSqlRow>(sql`
      SELECT id, disbursement_id, amount_minor::text AS amount_minor,
             requested_by_user_id, idempotency_key, status
        FROM payout_reversal_request
       WHERE idempotency_key = ${idempotencyKey}
          OR idempotency_key LIKE ${`${idempotencyKey}:%`}
       ORDER BY created_at, id`);
  }

  async findLiveReversalRequest(idempotencyKey: string): Promise<ReversalRequestRow | null> {
    const live = (await this.requestsForKey(idempotencyKey)).find(
      (row) => row.status !== "cancelled",
    );
    return live ? toRequest(live) : null;
  }

  async reserveReversal(input: ReserveReversalInput): Promise<ReversalRequestRow> {
    const columns = sql`id, disbursement_id, amount_minor::text AS amount_minor,
                        requested_by_user_id, idempotency_key, status`;
    const existing = await this.requestsForKey(input.idempotencyKey);
    const live = existing.find((row) => row.status !== "cancelled");
    if (live) return toRequest(live);
    // Asking again after a cancelled request is a new request, under its own key.
    const key =
      existing.length === 0
        ? input.idempotencyKey
        : `${input.idempotencyKey}:${existing.length + 1}`;
    const [row] = await this.rows<RequestSqlRow>(sql`
      INSERT INTO payout_reversal_request
        (disbursement_id, amount_minor, requested_by_user_id, idempotency_key)
      VALUES (${input.disbursementId}, ${input.amountMinor}, ${input.requestedByUserId}, ${key})
      RETURNING ${columns}`);
    if (!row) throw new Error("payout_reversal_request_not_written");
    return toRequest(row);
  }

  async findReversalRequest(requestId: string): Promise<ReversalRequestRow | null> {
    const [row] = await this.rows<RequestSqlRow>(sql`
      SELECT id, disbursement_id, amount_minor::text AS amount_minor, requested_by_user_id,
             idempotency_key, status
        FROM payout_reversal_request WHERE id = ${requestId}`);
    return row ? toRequest(row) : null;
  }

  async sumOpenReversalRequests(legalEntityId: string, exceptRequestId?: string): Promise<number> {
    const [row] = await this.rows<{ total: string }>(sql`
      SELECT COALESCE(sum(r.amount_minor), 0)::text AS total
        FROM payout_reversal_request r
        JOIN payout_disbursement d ON d.id = r.disbursement_id
        JOIN payout p ON p.id = d.payout_id
       WHERE p.legal_entity_id = ${legalEntityId} AND r.status = 'open'
         ${exceptRequestId ? sql`AND r.id <> ${exceptRequestId}` : sql``}`);
    return Number(row?.total ?? 0);
  }

  async sumOpenReversalRequestsOfTransfer(disbursementId: string): Promise<number> {
    const [row] = await this.rows<{ total: string }>(sql`
      SELECT COALESCE(sum(amount_minor), 0)::text AS total
        FROM payout_reversal_request
       WHERE disbursement_id = ${disbursementId} AND status = 'open'`);
    return Number(row?.total ?? 0);
  }

  async settleReversalRequest(requestId: string, stripeReversalId: string): Promise<boolean> {
    const rows = await this.rows<{ id: string }>(sql`
      UPDATE payout_reversal_request
         SET status = 'settled', stripe_reversal_id = ${stripeReversalId}, settled_at = now()
       WHERE id = ${requestId} AND status = 'open'
       RETURNING id`);
    return rows.length > 0;
  }

  async cancelReversalRequest(requestId: string): Promise<boolean> {
    const rows = await this.rows<{ id: string }>(sql`
      UPDATE payout_reversal_request SET status = 'cancelled', settled_at = now()
       WHERE id = ${requestId} AND status = 'open'
       RETURNING id`);
    return rows.length > 0;
  }
}
