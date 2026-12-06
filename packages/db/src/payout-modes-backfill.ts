/**
 * Brings payouts that exist before the payout-mode schema (migration 0426) and the open-payout
 * model under them.
 *
 * What it does:
 *   1. Every payout with a Stripe transfer ID gets one legacy `stripe` money movement for its net
 *      (not tied to a line). Written by `--apply`.
 *   2. A paid payout with a net of zero and no transfer gets `paid_method = none`; a paid payout
 *      with a Stripe transfer gets `stripe`. Written by `--apply`.
 *   3. A paid payout whose recorded transfer ID is not a Stripe transfer ID becomes
 *      `outside_stripe`: a legacy money movement by method Other with the text as its reference,
 *      listed for finance to confirm. Written by `--apply`.
 *   4. Anything no rule covers (for example a paid payout with a net above zero and no transfer
 *      ID) is listed and never touched.
 *   5. Sellers with more than one open payout and no transfer attempt: the oldest keeps the others'
 *      lines (refund and dispute lines of the same payment are added together, so the one line per
 *      payment and kind rule holds), its figures are the sum, and each emptied payout is closed
 *      `void` with a note. A seller whose open payout was attempted, or whose bill was already
 *      sent, is left and listed. Written by `--apply`.
 *   6. The Books bill raised when each open payout was created is cancelled, because a bill is now
 *      raised once, when the payout stops taking lines. Only a bill that was never sent can be
 *      cancelled (the books' own rule); one already sent is listed and its payout left as it is.
 *      A cancelled bill keeps its reference taken, so each such payout's bill version goes up by
 *      one and it is billed again under the next reference (`...-2`) at its first exit from open,
 *      dated that day. Every open payout from here on is billed at its exit, dated that day.
 *      Written by `--apply`. A payout whose figures moved since its bill is closed by the same
 *      step: the old bill is gone, the new one is built from the payout as it then stands.
 *   7. When no seller has more than one open payout, the one-open-payout index is created.
 *   8. `clawback_pending` payouts stay as they are and are listed.
 *   9. Payouts with a stored statement address are counted; their files are moved under private
 *      storage by the statement change, not here.
 *
 * The report and the write share their queries, so a dry run lists exactly what `--apply` writes,
 * and a second run finds nothing left. `--apply` runs in one transaction that waits for no lock
 * longer than the lock timeout, and it holds the payout table against writers only for its own few
 * statements; run it with settlement and payout jobs switched off. It calls no outside service:
 * the Books documents it cancels are the registry's own rows.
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

/** One Books document (per target) raised for a payout when it was created. */
export type BooksBillToVoid = {
  documentId: string;
  payoutId: string;
  state: string;
  /** The books it was made for, `provider/mode`, or null when none was chosen. */
  target: string | null;
  /** What the bill is for, in pence. */
  billMinor: number;
  /** What the payout nets now, in pence. */
  payoutNetMinor: number;
  /** The payout's figures have moved since the bill was made, so the bill is wrong today. */
  figuresMoved: boolean;
  /**
   * Whether it is cancelled: the books' own rule lets it be (it was never sent) and so it does for
   * every other bill of the same payout. A payout with one bill already sent (issued, being sent,
   * unknown or under review with something owed) keeps all of them, and is left as it is.
   */
  voidable: boolean;
  /**
   * The reference the payout is billed under at its first exit from open when this one is
   * cancelled; null for a payout this run closes (it is never billed) and for a bill left alone.
   */
  rebilledAs: string | null;
  /** The payout this run closes into another, when it is one of a seller's several open payouts. */
  closedInto: string | null;
};

/** Where the one-open-payout index stands. */
export type OpenIndexState =
  | { state: "exists" }
  | { state: "would_create" }
  | { state: "blocked"; sellers: number };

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
  /** What `--apply` combines and cancels. */
  combine: { sellers: CombinePlan[]; booksBills: BooksBillToVoid[] };
  /** Open payouts left as they are because their bill was already sent, with that bill. */
  leftWithSentBill: BooksBillToVoid[];
  /** Sellers left with several open payouts (an attempted one among them), which the index waits for. */
  leftOpenSellers: string[];
  openIndex: OpenIndexState;
  clawbackPending: { payoutId: string; netMinor: number }[];
  statements: { payoutsWithStoredAddress: number };
};

export type PayoutModesApplyResult = {
  /** The payouts classified inside the transaction, before anything was written. */
  payouts: ClassifiedPayout[];
  legacyStripeDisbursementsAdded: number;
  legacyOutsideStripeDisbursementsAdded: number;
  paidMethodsSet: number;
  /** The sellers whose open payouts were combined, as planned inside the transaction. */
  combined: CombinePlan[];
  /** The Books documents cancelled. */
  voided: BooksBillToVoid[];
  /** Payouts that will be billed again under the next reference, and every open payout dated by its exit. */
  payoutsBilledAtExit: number;
  openIndex: OpenIndexState;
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
    -- its lines, so the transfer was for the net today plus what was reversed. Positive reversal lines
    -- are credits for money recovered from the seller, and say nothing about this payout's transfer.
    SELECT p.id, p.legal_entity_id, p.status, p.stripe_transfer_id, p.paid_method, p.processed_at,
           p.created_at, p.net_amount, round(p.net_amount * 100)::bigint AS net_minor,
           COALESCE((SELECT -sum(round(l.amount * 100)) FROM payout_line l
                      WHERE l.payout_id = p.id AND l.kind = 'reversal' AND l.amount < 0), 0)::bigint AS reversed_minor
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
 * the note that a buyer paid outside Stripe, is not an attempt. A seller is left out when any of
 * these payouts carries a bill that was already sent: its lines cannot move without that bill
 * no longer matching.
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
        AND NOT EXISTS (
          SELECT 1 FROM open o2
           WHERE o2.legal_entity_id = o.legal_entity_id AND EXISTS (${SENT_BILL_OF("o2.id")}))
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
 * A bill of the open payout that cannot be cancelled: sent to the books, being sent, of unknown
 * outcome, or under review with something owed. The books' own rule (`cancel`) lets only a bill
 * that was never sent be cancelled.
 */
function SENT_BILL_OF(payoutId: string): string {
  return `SELECT 1 FROM accounting_document d
           WHERE d.product = 'bid' AND d.kind = 'bill' AND d.state <> 'cancelled'
             AND d.lax_reference = ${BILL_REFERENCE_OF(payoutId)}
             AND NOT ${VOIDABLE_DOCUMENT}`;
}

/** The LAX reference of the payout's current bill: its id, then the version from the second on. */
function BILL_REFERENCE_OF(payoutId: string): string {
  return `('LAX-BID-BILL-' || lower(${payoutId}::text) || CASE WHEN (SELECT bill_version FROM payout WHERE id = ${payoutId}) > 1 THEN '-' || (SELECT bill_version FROM payout WHERE id = ${payoutId})::text ELSE '' END)`;
}

/** What `cancel` allows: never sent, or nothing owed and nothing at the provider. */
const VOIDABLE_DOCUMENT = `(d.state IN ('pending', 'failed')
    OR (d.state = 'needs_review' AND d.review_lookup = 'clear' AND d.provider_id IS NULL))`;

type BillRow = {
  document_id: string;
  payout_id: string;
  state: string;
  target_provider: string | null;
  target_mode: string | null;
  bill_pence: string;
  net_minor: string;
  bill_version: number;
  voidable: boolean;
};

/**
 * The Books documents raised when each open payout was created (or by a later release that raised
 * a bill for it): every non-cancelled bill under the payout's current reference, one per target.
 */
async function openPayoutBills(client: BackfillConnection): Promise<BillRow[]> {
  const { rows } = await client.query(
    `SELECT d.id AS document_id, p.id AS payout_id, d.state, d.target_provider, d.target_mode,
            d.gross_pence AS bill_pence, round(p.net_amount * 100)::bigint AS net_minor,
            p.bill_version, ${VOIDABLE_DOCUMENT} AS voidable
       FROM payout p
       JOIN accounting_document d
         ON d.product = 'bid' AND d.kind = 'bill' AND d.state <> 'cancelled'
        AND d.lax_reference = 'LAX-BID-BILL-' || lower(p.id::text)
            || CASE WHEN p.bill_version > 1 THEN '-' || p.bill_version::text ELSE '' END
      WHERE p.status = 'scheduled'
      ORDER BY p.created_at, p.id, d.created_at, d.id`,
  );
  return rows as BillRow[];
}

/**
 * The bills `--apply` cancels and the ones it leaves, each with the payout it belongs to and where
 * that payout is billed again. A payout this run closes is never billed; a payout left because
 * its seller's bill was already sent keeps its bill.
 */
async function booksBillPlans(
  client: BackfillConnection,
  combine: readonly CombinePlan[],
): Promise<{ voided: BooksBillToVoid[]; left: BooksBillToVoid[] }> {
  const closedInto = new Map<string, string>();
  for (const seller of combine) {
    for (const closing of seller.closing) closedInto.set(closing.payoutId, seller.keepPayoutId);
  }
  const voided: BooksBillToVoid[] = [];
  const left: BooksBillToVoid[] = [];
  const rows = await openPayoutBills(client);
  // A payout has one bill per target. It is billed again only when every one of them can be
  // cancelled: with one already sent, the payout keeps all of them and is left as it is.
  const hasSentBill = new Set(rows.filter((row) => !row.voidable).map((row) => row.payout_id));
  for (const row of rows) {
    const into = closedInto.get(row.payout_id) ?? null;
    const cancellable = !hasSentBill.has(row.payout_id);
    const bill: BooksBillToVoid = {
      documentId: row.document_id,
      payoutId: row.payout_id,
      state: row.state,
      target: row.target_provider ? `${row.target_provider}/${row.target_mode}` : null,
      billMinor: Number(row.bill_pence),
      payoutNetMinor: Number(row.net_minor),
      figuresMoved: Number(row.bill_pence) !== Number(row.net_minor),
      voidable: cancellable,
      rebilledAs:
        cancellable && into === null
          ? `LAX-BID-BILL-${row.payout_id.toLowerCase()}-${row.bill_version + 1}`
          : null,
      closedInto: into,
    };
    (cancellable ? voided : left).push(bill);
  }
  return { voided, left };
}

/** The state of the one-open-payout index, and how many sellers still keep it from being built. */
async function openIndexState(
  client: BackfillConnection,
  leftOpenSellers: readonly string[],
): Promise<OpenIndexState> {
  const { rows } = await client.query(
    "SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'payout_one_open_per_seller_uidx'",
  );
  if (rows.length > 0) return { state: "exists" };
  return leftOpenSellers.length > 0
    ? { state: "blocked", sellers: leftOpenSellers.length }
    : { state: "would_create" };
}

/**
 * Sellers that still have more than one open payout once the plan is carried out: those whose
 * payouts were left (an attempted one, or a bill already sent).
 */
async function sellersLeftWithSeveralOpen(
  client: BackfillConnection,
  combine: readonly CombinePlan[],
): Promise<string[]> {
  const closing = new Map(combine.map((plan) => [plan.legalEntityId, plan.closing.length]));
  const { rows } = await client.query(
    `SELECT legal_entity_id, count(*)::int AS open FROM payout WHERE status = 'scheduled'
      GROUP BY legal_entity_id HAVING count(*) > 1
      ORDER BY legal_entity_id`,
  );
  return (rows as { legal_entity_id: string; open: number }[])
    .filter((row) => row.open - (closing.get(row.legal_entity_id) ?? 0) > 1)
    .map((row) => row.legal_entity_id);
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
  const combine = await combinePlans(client);
  const bills = await booksBillPlans(client, combine);
  const leftOpenSellers = await sellersLeftWithSeveralOpen(client, combine);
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
    combine: { sellers: combine, booksBills: bills.voided },
    leftWithSentBill: bills.left,
    leftOpenSellers,
    openIndex: await openIndexState(client, leftOpenSellers),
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
 * Moves each closing payout's lines onto the one that stays. A refund, dispute or similar line for
 * a payment the staying payout already has a line of the same kind for is added to that line (one
 * line per payment and kind), as a new refund joining the open payout is; everything else moves.
 * The staying payout's figures are the sum of the two payouts' stored figures, and its seller-terms
 * totals are worked again from its sale lines. Each emptied payout is closed `void`, with nothing
 * left on it.
 */
async function combineOpenPayouts(client: BackfillConnection, plan: CombinePlan): Promise<void> {
  const keep = plan.keepPayoutId;
  for (const closing of plan.closing) {
    const from = closing.payoutId;
    await client.query(
      `UPDATE payout_line k
          SET amount = k.amount + c.amount,
              buyer_refund_pence = CASE
                WHEN k.kind <> 'refund' THEN k.buyer_refund_pence
                ELSE COALESCE(k.buyer_refund_pence, round(-k.amount * 100)::bigint)
                     + COALESCE(c.buyer_refund_pence, round(-c.amount * 100)::bigint) END
         FROM payout_line c
        WHERE c.payout_id = $1 AND k.payout_id = $2 AND c.payment_id IS NOT NULL
          AND c.payment_id = k.payment_id AND c.kind = k.kind AND c.kind <> 'sale'`,
      [from, keep],
    );
    await client.query(
      `DELETE FROM payout_line c
        USING payout_line k
        WHERE c.payout_id = $1 AND k.payout_id = $2 AND c.payment_id IS NOT NULL
          AND c.payment_id = k.payment_id AND c.kind = k.kind AND c.kind <> 'sale'`,
      [from, keep],
    );
    await client.query("UPDATE payout_line SET payout_id = $2 WHERE payout_id = $1", [from, keep]);
    await client.query(
      `UPDATE payout k
          SET gross_amount = k.gross_amount + c.gross_amount,
              platform_fee = k.platform_fee + c.platform_fee,
              stripe_fee = k.stripe_fee + c.stripe_fee,
              net_amount = k.net_amount + c.net_amount,
              period_start = least(k.period_start, c.period_start),
              period_end = greatest(k.period_end, c.period_end)
         FROM payout c
        WHERE k.id = $2 AND c.id = $1`,
      [from, keep],
    );
    await client.query(
      `UPDATE payout
          SET status = 'void', frozen_at = now(), gross_amount = 0, platform_fee = 0, stripe_fee = 0,
              net_amount = 0, hammer_amount = NULL, commission_amount = NULL,
              commission_vat_amount = NULL,
              closed_note = 'Combined into the seller''s open payout ' || $2::text
        WHERE id = $1`,
      [from, keep],
    );
  }
  await joinHeldLines(client, plan.legalEntityId, keep);
  // The seller-terms totals are always the sale lines' snapshots added up, all or none.
  await client.query(
    `UPDATE payout p
        SET hammer_amount = t.hammer, commission_amount = t.commission,
            commission_vat_amount = t.vat
       FROM (SELECT sum(s.hammer_pence)::numeric / 100 AS hammer,
                    sum(s.commission_pence)::numeric / 100 AS commission,
                    sum(s.commission_vat_pence)::numeric / 100 AS vat
               FROM payout_line l JOIN sale_seller_terms s ON s.id = l.seller_terms_id
              WHERE l.payout_id = $1 AND l.kind = 'sale') t
      WHERE p.id = $1 AND t.hammer IS NOT NULL`,
    [keep],
  );
}

/**
 * Takes the refund and dispute lines held for the seller (while a payout of theirs was frozen) into
 * the payout that is kept, in the same transaction: a line on a payment and kind the payout has is
 * added to that line, the others move over, and the payout's gross and net change by what they
 * come to (these lines carry no commission). A line whose sale is itself held stays held with it.
 */
async function joinHeldLines(
  client: BackfillConnection,
  legalEntityId: string,
  keepPayoutId: string,
): Promise<void> {
  const eligible = `c.payout_id IS NULL AND c.held_legal_entity_id = $1 AND c.kind <> 'sale'
    AND (c.payment_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM payout_line s
           WHERE s.payment_id = c.payment_id AND s.kind = 'sale'
             AND s.payout_id IS NULL AND s.held_legal_entity_id = $1))`;
  const { rows } = await client.query(
    `SELECT COALESCE(sum(c.amount), 0)::text AS amount, count(*)::int AS lines
       FROM payout_line c WHERE ${eligible}`,
    [legalEntityId],
  );
  const held = rows[0] as { amount: string; lines: number } | undefined;
  if (!held || held.lines === 0) return;
  await client.query(
    `UPDATE payout_line k
        SET amount = k.amount + c.amount,
            buyer_refund_pence = CASE
              WHEN k.kind <> 'refund' THEN k.buyer_refund_pence
              ELSE COALESCE(k.buyer_refund_pence, round(-k.amount * 100)::bigint)
                   + COALESCE(c.buyer_refund_pence, round(-c.amount * 100)::bigint) END
       FROM payout_line c
      WHERE ${eligible} AND k.payout_id = $2 AND c.payment_id IS NOT NULL
        AND c.payment_id = k.payment_id AND c.kind = k.kind`,
    [legalEntityId, keepPayoutId],
  );
  await client.query(
    `DELETE FROM payout_line c
      USING payout_line k
      WHERE ${eligible} AND k.payout_id = $2 AND c.payment_id IS NOT NULL
        AND c.payment_id = k.payment_id AND c.kind = k.kind`,
    [legalEntityId, keepPayoutId],
  );
  await client.query(
    `UPDATE payout_line c
        SET payout_id = $2, held_at = NULL, held_reason = NULL, held_cause = NULL,
            held_legal_entity_id = NULL
      WHERE ${eligible}`,
    [legalEntityId, keepPayoutId],
  );
  await client.query(
    `UPDATE payout SET gross_amount = gross_amount + $2::numeric, net_amount = net_amount + $2::numeric
      WHERE id = $1`,
    [keepPayoutId, held.amount],
  );
}

/**
 * Cancels each bill that was never sent, as the books' own `cancel` does: the document ends
 * `cancelled` with nothing left of the send, and its history says so.
 */
async function cancelBills(
  client: BackfillConnection,
  documentIds: readonly string[],
): Promise<void> {
  if (documentIds.length === 0) return;
  const { rowCount } = await client.query(
    `WITH target AS (
       SELECT d.id, d.state FROM accounting_document d
        WHERE d.id = ANY($1::uuid[]) AND ${VOIDABLE_DOCUMENT} FOR UPDATE
     ), moved AS (
       UPDATE accounting_document d
          SET state = 'cancelled', lease_token = NULL, lease_expires_at = NULL, settles_at = NULL,
              review_lookup = NULL, needs_review_reason = NULL, provider_id = NULL,
              provider_number = NULL, pdf_ref = NULL, mismatch_field = NULL,
              mismatch_difference_pence = NULL, updated_at = now()
         FROM target t WHERE d.id = t.id
       RETURNING d.id, t.state AS from_state, d.attempts
     )
     INSERT INTO accounting_document_event
       (document_id, action, from_state, to_state, attempts, detail, occurred_at)
     SELECT id, 'cancel', from_state, 'cancelled', attempts,
            '{"by": "payout_modes_backfill"}'::jsonb, now()
       FROM moved`,
    [documentIds],
  );
  if ((rowCount ?? 0) !== documentIds.length) {
    throw new Error("A bill changed while the backfill was cancelling it; run it again.");
  }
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
    // The open-payout model, from the same plans a dry run prints.
    const combined = await combinePlans(client);
    const bills = await booksBillPlans(client, combined);
    for (const plan of combined) await combineOpenPayouts(client, plan);
    await cancelBills(
      client,
      bills.voided.map((bill) => bill.documentId),
    );
    const billedAtExit = await client.query(
      `UPDATE payout p
          SET bill_at_creation = false,
              bill_version = p.bill_version + CASE WHEN p.id = ANY($1::uuid[]) THEN 1 ELSE 0 END
        WHERE p.status = 'scheduled' AND (p.bill_at_creation OR p.id = ANY($1::uuid[]))
          AND NOT EXISTS (
            SELECT 1 FROM accounting_document d
             WHERE d.product = 'bid' AND d.kind = 'bill' AND d.state <> 'cancelled'
               AND d.lax_reference = 'LAX-BID-BILL-' || lower(p.id::text)
                   || CASE WHEN p.bill_version > 1 THEN '-' || p.bill_version::text ELSE '' END)`,
      [[...new Set(bills.voided.map((bill) => bill.payoutId))]],
    );
    const leftOpen = await sellersLeftWithSeveralOpen(client, []);
    let openIndex = await openIndexState(client, leftOpen);
    if (openIndex.state === "would_create") {
      await client.query(
        `CREATE UNIQUE INDEX payout_one_open_per_seller_uidx ON payout (legal_entity_id) WHERE status = 'scheduled'`,
      );
      openIndex = { state: "exists" };
    }
    await client.query("COMMIT");
    return {
      payouts,
      legacyStripeDisbursementsAdded: stripe.rowCount ?? 0,
      legacyOutsideStripeDisbursementsAdded: outside.rowCount ?? 0,
      paidMethodsSet: methods.rowCount ?? 0,
      combined,
      voided: bills.voided,
      payoutsBilledAtExit: billedAtExit.rowCount ?? 0,
      openIndex,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}
