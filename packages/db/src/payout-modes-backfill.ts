/**
 * Brings payouts that exist before the payout-mode schema (migration 0426) under it.
 *
 * What it does, and what it only reports:
 *   1. Every payout with a Stripe transfer ID gets one legacy `stripe` money movement for its net
 *      (not tied to a line). Written by `--apply`.
 *   2. A paid payout with a net of zero and no transfer gets `paid_method = none`; a paid payout
 *      with a Stripe transfer gets `stripe`. Written by `--apply`.
 *   3. A paid payout whose recorded transfer ID is not a Stripe transfer ID becomes
 *      `outside_stripe`: a legacy money movement by method Other with the text as its reference,
 *      listed for finance to confirm. Written by `--apply`.
 *   4. Anything no rule covers (for example a paid payout with a net above zero and no transfer
 *      ID) is listed and never touched.
 *   5. Sellers with more than one open payout and no transfer attempt: reported only (the lines
 *      that would move, the payouts that would close, the new net and the Books bills that would be
 *      voided). Combining them runs with the payout rework that needs it.
 *   6. `clawback_pending` payouts stay as they are and are listed.
 *   7. Payouts with a stored statement address are counted; their files are moved under private
 *      storage by the statement change, not here.
 *
 * The report and the write share one classification query, so a dry run lists exactly what
 * `--apply` writes, and a second run finds nothing left. `--apply` runs in one transaction that
 * waits for no lock longer than the lock timeout, and it holds the payout table against writers
 * only for its own few statements; run it with settlement and payout jobs switched off.
 */

export type BackfillConnection = {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number | null }>;
};

export const DEFAULT_PAYOUT_MODES_BACKFILL_LOCK_TIMEOUT_MS = 5000;

export type PayoutModesBucket = "stripe_transfer" | "zero_net" | "outside_text" | "unclassified";

export type ClassifiedPayout = {
  payoutId: string;
  legalEntityId: string;
  status: string;
  /** The payout's net today, after any Stripe reversal lines were taken off it. */
  netMinor: number;
  /** What Stripe took back, from the payout's reversal lines (zero when none). */
  reversedMinor: number;
  stripeTransferId: string | null;
  bucket: PayoutModesBucket;
  /** The legacy money movement this run would add. */
  addsDisbursement: boolean;
  /** The `paid_method` this run would set. */
  setsPaidMethod: "stripe" | "outside_stripe" | "none" | null;
  /**
   * Staff marked it paid by typing the transfer ID, which is checked by its shape only. It is
   * written as a Stripe payment like any other; finance is asked to confirm it went through Stripe.
   */
  markedPaidByHand: boolean;
};

export type CombinePlan = {
  legalEntityId: string;
  /** The oldest open payout, which takes the others' lines. */
  keepPayoutId: string;
  keptNetMinor: number;
  newNetMinor: number;
  closing: {
    payoutId: string;
    netMinor: number;
    lines: { lineId: string; kind: string; amountMinor: number }[];
  }[];
};

export type BooksBillToVoid = { documentId: string; payoutId: string; state: string };

export type PayoutModesReport = {
  /** Payouts with something to do or to look at, with what `--apply` would do for each. */
  payouts: ClassifiedPayout[];
  counts: {
    legacyStripeDisbursements: number;
    legacyOutsideStripeDisbursements: number;
    paidMethodStripe: number;
    paidMethodOutsideStripe: number;
    paidMethodNone: number;
    unclassified: number;
  };
  /** Reported, never applied here. */
  combine: { sellers: CombinePlan[]; booksBills: BooksBillToVoid[] };
  clawbackPending: { payoutId: string; netMinor: number }[];
  statements: { payoutsWithStoredAddress: number };
};

export type PayoutModesApplyResult = {
  /** The payouts classified inside the transaction, before anything was written. */
  payouts: ClassifiedPayout[];
  legacyStripeDisbursementsAdded: number;
  legacyOutsideStripeDisbursementsAdded: number;
  paidMethodsSet: number;
};

/**
 * One row per payout, with the rule that covers it. Payout rules, in order:
 *  - a Stripe transfer ID (`tr_` and letters or digits) on a payout that is in transit, paid or
 *    reversed, with a net of zero or more and no negative reversal total: stripe_transfer. The
 *    money movement is for the net plus what was reversed, and records the reversed part. The same ID on an open, failed or
 *    blocked payout is not written: a transfer there is not confirmed, so it is listed;
 *  - paid, net zero, no transfer or the zero-amount marker: zero_net;
 *  - paid with a transfer ID that is neither a Stripe one nor the marker: outside_text;
 *  - any other payout that is paid without a method, or has a transfer ID: unclassified.
 */
const CLASSIFIED_PAYOUTS = `
  measured AS (
    -- A Stripe reversal adds a negative reversal line and the payout's net is worked out again from
    -- its lines, so the transfer was for the net today plus what was reversed.
    SELECT p.id, p.legal_entity_id, p.status, p.stripe_transfer_id, p.paid_method, p.processed_at,
           p.created_at, p.net_amount, round(p.net_amount * 100)::bigint AS net_minor,
           COALESCE((SELECT -sum(round(l.amount * 100)) FROM payout_line l
                      WHERE l.payout_id = p.id AND l.kind = 'reversal'), 0)::bigint AS reversed_minor
      FROM payout p
  ),
  classified AS (
    SELECT p.*,
           EXISTS (SELECT 1 FROM payout_disbursement d WHERE d.payout_id = p.id AND d.legacy)
             AS has_legacy,
           EXISTS (
             SELECT 1 FROM domain_events e
              WHERE e.aggregate_type = 'payout' AND e.aggregate_id = p.id::text
                AND e.event_type = 'payout.paid' AND e.payload->>'via' = 'mark_paid'
           ) AS marked_paid_by_hand,
           CASE
             WHEN p.stripe_transfer_id ~ '^tr_[A-Za-z0-9]+$' AND p.net_amount >= 0
               AND p.reversed_minor >= 0
               AND p.status IN ('in_transit', 'paid', 'reversed')
               THEN 'stripe_transfer'
             WHEN p.status = 'paid' AND p.net_amount = 0
               AND (p.stripe_transfer_id IS NULL OR p.stripe_transfer_id = 'zero_amount_skipped')
               THEN 'zero_net'
             WHEN p.status = 'paid' AND p.net_amount >= 0
               AND p.stripe_transfer_id IS NOT NULL
               AND p.stripe_transfer_id <> 'zero_amount_skipped'
               AND p.stripe_transfer_id !~ '^tr_'
               THEN 'outside_text'
             WHEN (p.status = 'paid' AND p.paid_method IS NULL) OR p.stripe_transfer_id IS NOT NULL
               THEN 'unclassified'
           END AS bucket
      FROM measured p
  ),
  actions AS (
    SELECT c.*,
           (c.bucket IN ('stripe_transfer', 'outside_text') AND NOT c.has_legacy) AS adds_disbursement,
           CASE
             WHEN c.status = 'paid' AND c.paid_method IS NULL THEN
               CASE c.bucket
                 WHEN 'stripe_transfer' THEN 'stripe'
                 WHEN 'zero_net' THEN 'none'
                 WHEN 'outside_text' THEN 'outside_stripe'
               END
           END AS sets_paid_method
      FROM classified c
  )`;

type ClassifiedRow = {
  id: string;
  legal_entity_id: string;
  status: string;
  net_minor: string;
  reversed_minor: string;
  stripe_transfer_id: string | null;
  bucket: PayoutModesBucket | null;
  adds_disbursement: boolean;
  sets_paid_method: "stripe" | "outside_stripe" | "none" | null;
  marked_paid_by_hand: boolean;
};

export async function classifyPayouts(client: BackfillConnection): Promise<ClassifiedPayout[]> {
  const { rows } = await client.query(
    `WITH ${CLASSIFIED_PAYOUTS}
     SELECT id, legal_entity_id, status, net_minor, reversed_minor, stripe_transfer_id, bucket,
            adds_disbursement, sets_paid_method, marked_paid_by_hand
       FROM actions
      WHERE bucket = 'unclassified' OR adds_disbursement OR sets_paid_method IS NOT NULL
      ORDER BY created_at, id`,
  );
  return (rows as ClassifiedRow[]).map((row) => ({
    payoutId: row.id,
    legalEntityId: row.legal_entity_id,
    status: row.status,
    netMinor: Number(row.net_minor),
    reversedMinor: Number(row.reversed_minor),
    stripeTransferId: row.stripe_transfer_id,
    bucket: row.bucket ?? "unclassified",
    addsDisbursement: row.adds_disbursement,
    setsPaidMethod: row.sets_paid_method,
    markedPaidByHand: row.marked_paid_by_hand,
  }));
}

type CombineRow = {
  legal_entity_id: string;
  payout_id: string;
  net_minor: string;
  keep: boolean;
  line_id: string | null;
  kind: string | null;
  line_minor: string | null;
};

/**
 * Open payouts with no transfer attempt, per seller, for sellers with more than one. An attempt
 * leaves a transfer ID, a money movement, or a failure reason that starts `stripe_transfer_` (a
 * refused one, or one whose outcome Stripe has not confirmed). A reason of another kind, such as
 * the note that a buyer paid outside Stripe, is not an attempt.
 */
async function combinePlans(client: BackfillConnection): Promise<CombinePlan[]> {
  const { rows } = await client.query(
    `WITH open AS (
       SELECT p.id, p.legal_entity_id, round(p.net_amount * 100)::bigint AS net_minor,
              row_number() OVER (PARTITION BY p.legal_entity_id ORDER BY p.created_at, p.id) AS position,
              count(*) OVER (PARTITION BY p.legal_entity_id) AS open_count
         FROM payout p
        WHERE p.status = 'scheduled'
          AND p.stripe_transfer_id IS NULL
          AND (p.failure_reason IS NULL OR NOT starts_with(p.failure_reason, 'stripe_transfer_'))
          AND NOT EXISTS (SELECT 1 FROM payout_disbursement d WHERE d.payout_id = p.id)
     )
     SELECT o.legal_entity_id, o.id AS payout_id, o.net_minor, (o.position = 1) AS keep,
            l.id AS line_id, l.kind, round(l.amount * 100)::bigint AS line_minor
       FROM open o
       LEFT JOIN payout_line l ON l.payout_id = o.id AND o.position > 1
      WHERE o.open_count > 1
      ORDER BY o.legal_entity_id, o.position, l.created_at, l.id`,
  );
  const bySeller = new Map<string, CombinePlan>();
  for (const row of rows as CombineRow[]) {
    let plan = bySeller.get(row.legal_entity_id);
    if (!plan) {
      plan = {
        legalEntityId: row.legal_entity_id,
        keepPayoutId: "",
        keptNetMinor: 0,
        newNetMinor: 0,
        closing: [],
      };
      bySeller.set(row.legal_entity_id, plan);
    }
    const net = Number(row.net_minor);
    if (row.keep) {
      plan.keepPayoutId = row.payout_id;
      plan.keptNetMinor = net;
      plan.newNetMinor += net;
      continue;
    }
    let closing = plan.closing.find((item) => item.payoutId === row.payout_id);
    if (!closing) {
      closing = { payoutId: row.payout_id, netMinor: net, lines: [] };
      plan.closing.push(closing);
      plan.newNetMinor += net;
    }
    if (row.line_id && row.kind && row.line_minor !== null) {
      closing.lines.push({
        lineId: row.line_id,
        kind: row.kind,
        amountMinor: Number(row.line_minor),
      });
    }
  }
  return [...bySeller.values()];
}

/**
 * The Books bills raised when each open payout was created. Every open payout's bill is voided,
 * because the bill is now raised once, when the payout stops taking lines.
 */
async function booksBillsToVoid(client: BackfillConnection): Promise<BooksBillToVoid[]> {
  const { rows } = await client.query(
    `SELECT d.id AS document_id, p.id AS payout_id, d.state
       FROM payout p
       JOIN accounting_document d
         ON d.product = 'bid' AND d.kind = 'bill' AND d.state <> 'cancelled'
        AND right(d.lax_reference, 36) = p.id::text
      WHERE p.status = 'scheduled'
      ORDER BY p.created_at, p.id, d.id`,
  );
  return (rows as { document_id: string; payout_id: string; state: string }[]).map((row) => ({
    documentId: row.document_id,
    payoutId: row.payout_id,
    state: row.state,
  }));
}

/**
 * Reads only, inside one repeatable-read read-only transaction, so every part of the report comes
 * from the same snapshot and nothing can be written. Needs one connection, not a pool.
 */
export async function reportPayoutModesBackfill(
  client: BackfillConnection,
): Promise<PayoutModesReport> {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const report = await readReport(client);
    await client.query("COMMIT");
    return report;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

async function readReport(client: BackfillConnection): Promise<PayoutModesReport> {
  const payouts = await classifyPayouts(client);
  const clawback = await client.query(
    `SELECT id, round(net_amount * 100)::bigint AS net_minor
       FROM payout WHERE status = 'clawback_pending' ORDER BY created_at, id`,
  );
  const statements = await client.query(
    "SELECT count(*)::int AS n FROM payout WHERE statement_url IS NOT NULL",
  );
  const count = (predicate: (item: ClassifiedPayout) => boolean) =>
    payouts.filter(predicate).length;
  return {
    payouts,
    counts: {
      legacyStripeDisbursements: count((p) => p.addsDisbursement && p.bucket === "stripe_transfer"),
      legacyOutsideStripeDisbursements: count(
        (p) => p.addsDisbursement && p.bucket === "outside_text",
      ),
      paidMethodStripe: count((p) => p.setsPaidMethod === "stripe"),
      paidMethodOutsideStripe: count((p) => p.setsPaidMethod === "outside_stripe"),
      paidMethodNone: count((p) => p.setsPaidMethod === "none"),
      unclassified: count((p) => p.bucket === "unclassified"),
    },
    combine: { sellers: await combinePlans(client), booksBills: await booksBillsToVoid(client) },
    clawbackPending: (clawback.rows as { id: string; net_minor: string }[]).map((row) => ({
      payoutId: row.id,
      netMinor: Number(row.net_minor),
    })),
    statements: {
      payoutsWithStoredAddress: Number((statements.rows[0] as { n: number } | undefined)?.n ?? 0),
    },
  };
}

/**
 * Writes steps 1 to 3 in one transaction. A lock timeout rolls everything back and throws, and
 * running it again is safe: what is already written is not written again (the rows to add are
 * chosen by what is missing, and an insert that would collide fails loudly rather than skipping).
 */
export async function applyPayoutModesBackfill(
  client: BackfillConnection,
  options: { lockTimeoutMs?: number } = {},
): Promise<PayoutModesApplyResult> {
  const timeout = options.lockTimeoutMs ?? DEFAULT_PAYOUT_MODES_BACKFILL_LOCK_TIMEOUT_MS;
  if (!Number.isInteger(timeout) || timeout < 0) {
    throw new RangeError("lockTimeoutMs must be a whole number of milliseconds");
  }
  await client.query("BEGIN");
  try {
    await client.query(`SET LOCAL lock_timeout = ${timeout}`);
    await client.query("LOCK TABLE payout IN SHARE ROW EXCLUSIVE MODE");
    // The same list a dry run prints, from inside the transaction that then writes it.
    const payouts = await classifyPayouts(client);
    const stripe = await client.query(
      `WITH ${CLASSIFIED_PAYOUTS}
       INSERT INTO payout_disbursement
         (payout_id, method, status, amount_minor, stripe_transfer_id, reversed_amount_minor,
          legacy, created_at, updated_at)
       SELECT a.id, 'stripe', 'created', a.net_minor + a.reversed_minor, a.stripe_transfer_id,
              a.reversed_minor, true, COALESCE(a.processed_at, a.created_at), now()
         FROM actions a
        WHERE a.adds_disbursement AND a.bucket = 'stripe_transfer'`,
    );
    const outside = await client.query(
      `WITH ${CLASSIFIED_PAYOUTS}
       INSERT INTO payout_disbursement
         (payout_id, method, status, amount_minor, paid_on, outside_method, reference, legacy,
          created_at, updated_at)
       SELECT a.id, 'outside_stripe', 'created', a.net_minor,
              (COALESCE(a.processed_at, a.created_at) AT TIME ZONE 'Europe/London')::date,
              'other', a.stripe_transfer_id, true, COALESCE(a.processed_at, a.created_at), now()
         FROM actions a
        WHERE a.adds_disbursement AND a.bucket = 'outside_text'`,
    );
    const methods = await client.query(
      `WITH ${CLASSIFIED_PAYOUTS}
       UPDATE payout p SET paid_method = a.sets_paid_method
         FROM actions a
        WHERE a.id = p.id AND a.sets_paid_method IS NOT NULL AND p.paid_method IS NULL`,
    );
    await client.query("COMMIT");
    return {
      payouts,
      legacyStripeDisbursementsAdded: stripe.rowCount ?? 0,
      legacyOutsideStripeDisbursementsAdded: outside.rowCount ?? 0,
      paidMethodsSet: methods.rowCount ?? 0,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}
