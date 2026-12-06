import type { Database } from "@auction/db";
import { type SQL, sql } from "drizzle-orm";
import type {
  IPayoutRecoveryRepository,
  RecordRecoveryInput,
  RecordReversalInput,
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
        (disbursement_id, stripe_reversal_id, amount_minor, stripe_event_id, requested_by_user_id)
      VALUES (${input.disbursementId}, ${input.stripeReversalId}, ${input.amountMinor},
              ${input.stripeEventId ?? null}, ${input.requestedByUserId ?? null})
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

  async attachReversalLine(stripeReversalId: string, lineId: string): Promise<void> {
    await this.db.execute(sql`
      UPDATE payout_disbursement_reversal SET line_id = ${lineId}
       WHERE stripe_reversal_id = ${stripeReversalId}`);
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

  async attachRecoveryLine(recoveryId: string, lineId: string): Promise<void> {
    await this.db.execute(
      sql`UPDATE payout_recovery SET line_id = ${lineId} WHERE id = ${recoveryId}`,
    );
  }

  async findLineIdBySourceEvent(sourceEventId: string): Promise<string | null> {
    const [row] = await this.rows<{ id: string }>(sql`
      SELECT id FROM payout_line WHERE source_event_id = ${sourceEventId} LIMIT 1`);
    return row?.id ?? null;
  }
}
