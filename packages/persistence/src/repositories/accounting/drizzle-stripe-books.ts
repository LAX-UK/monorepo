import { createHash } from "node:crypto";
import {
  IN_FLIGHT_STATES,
  type LegalEntity,
  PRODUCTS,
  type Product,
  legalEntityFor,
} from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import {
  accountingDocument,
  accountingReconciliationReport,
  accountingStripeAccount,
  accountingStripeBalanceTxn,
  accountingStripeCursor,
} from "@auction/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type {
  ClearingMovements,
  DayKindTotals,
  IStripeBooksLedger,
  IStripeReconciliationStore,
  ParkedBalanceTransaction,
  PayoutKindTotals,
  StripeAccountState,
  StripeBalanceOutcome,
  StripeBalanceRow,
  StripeChargeRefs,
  StripeRecordResult,
  UnbookedMovement,
} from "../../interfaces/accounting-stripe.js";
import type { AccountingClock } from "../../interfaces/accounting.js";
import { isPgCheckViolation } from "../../lib/pg-unique-violation.js";
import { DrizzleAccountingDocumentRegistry } from "./drizzle-accounting-document.registry.js";

/** A document the registry refused while a balance transaction was recorded; nothing was kept. */
export class StripeLedgerRefusedError extends Error {
  readonly retryable = false;
  constructor(
    readonly code: string,
    readonly reference: string,
  ) {
    super(`accounting_stripe_ledger_refused:${code}:${reference}`);
    this.name = "StripeLedgerRefusedError";
  }
}

/** The documents' reference is held by a cancelled document: booking again would send nothing. */
class CancelledReplay extends Error {}

function productsOf(entity: LegalEntity): Product[] {
  return PRODUCTS.filter((p) => legalEntityFor(p) === entity);
}

function toAccountState(row: {
  stripeAccountId: string;
  product: Product;
  readThrough: Date | null;
  openingBalancePence: number | null;
  openingOn: string | null;
}): StripeAccountState {
  return {
    stripeAccountId: row.stripeAccountId,
    product: row.product,
    readThrough: row.readThrough,
    opening:
      row.openingBalancePence !== null && row.openingOn !== null
        ? { balancePence: row.openingBalancePence, on: row.openingOn }
        : null,
  };
}

const ACCOUNT_COLUMNS = {
  stripeAccountId: accountingStripeAccount.stripeAccountId,
  product: accountingStripeAccount.product,
  readThrough: accountingStripeCursor.readThrough,
  openingBalancePence: accountingStripeAccount.openingBalancePence,
  openingOn: accountingStripeAccount.openingOn,
};

/**
 * The daily Stripe job's store (migration 0386). See `IStripeBooksLedger`: the balance
 * transaction's row and its documents are written in one transaction, and the row's primary key
 * decides which run books it.
 */
export class DrizzleStripeBooksLedger implements IStripeBooksLedger {
  constructor(
    private readonly db: Database,
    private readonly clock: AccountingClock,
  ) {}

  async accounts(): Promise<readonly StripeAccountState[]> {
    const rows = await this.db
      .select(ACCOUNT_COLUMNS)
      .from(accountingStripeAccount)
      .leftJoin(
        accountingStripeCursor,
        eq(accountingStripeCursor.stripeAccountId, accountingStripeAccount.stripeAccountId),
      )
      .orderBy(accountingStripeAccount.stripeAccountId);
    return rows.map(toAccountState);
  }

  async productsForCharge(refs: StripeChargeRefs): Promise<readonly Product[]> {
    const pi = refs.paymentIntentId;
    const ch = refs.chargeId;
    if (pi === null && ch === null) return [];
    // Bid: a payment or a payment group LAX stored with this charge or PaymentIntent. Shop: an
    // order, or an original sold directly in the Shop, holding the PaymentIntent, each asked
    // through its definer function (the worker cannot read the columns itself).
    const result = await this.db.execute<{ product: Product }>(sql`
      select 'bid' as product where exists (
        select 1 from payment p
         where (${pi}::text is not null and p.stripe_payment_intent_id = ${pi}::text)
            or (${ch}::text is not null and p.stripe_charge_id = ${ch}::text)
        union all
        select 1 from payment_group g
         where (${pi}::text is not null and g.stripe_payment_intent_id = ${pi}::text)
            or (${ch}::text is not null and g.stripe_charge_id = ${ch}::text)
      )
      union all
      select 'shop' as product
       where ${pi}::text is not null and (
         accounting_stripe_shop_order(${pi}::text) is not null
         or accounting_stripe_shop_original_sale(${pi}::text) is not null
       )
    `);
    return result.rows.map((r) => r.product);
  }

  async record(row: StripeBalanceRow, outcome: StripeBalanceOutcome): Promise<StripeRecordResult> {
    try {
      return await this.recordOnce(row, outcome);
    } catch (error) {
      if (error instanceof CancelledReplay) {
        const parked = {
          outcome: "parked",
          product: outcome.product,
          reason: "was_cancelled",
        } as const;
        const result = await this.recordOnce(row, parked);
        return result === "recorded" ? "parked_instead" : result;
      }
      // A value the row's CHECKs or the registry refuse: parked for a person, in a transaction of
      // its own and with no documents, so one odd transaction never holds the account's cursor.
      if (!(error instanceof StripeLedgerRefusedError) && !isPgCheckViolation(error)) throw error;
      const parked = { outcome: "parked", product: null, reason: "unrecognised" } as const;
      const result = await this.recordOnce(parkableRow(row), parked);
      return result === "recorded" ? "parked_instead" : result;
    }
  }

  private async recordOnce(
    row: StripeBalanceRow,
    outcome: StripeBalanceOutcome,
  ): Promise<StripeRecordResult> {
    const at = this.clock.now();
    return this.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(accountingStripeBalanceTxn)
        .values({
          stripeAccountId: row.stripeAccountId,
          balanceTransactionId: row.id,
          type: row.type,
          currency: row.currency,
          amountPence: row.amountPence,
          feePence: row.feePence,
          createdAtStripe: row.createdAt,
          createdOn: row.createdOn,
          sourceId: row.sourceId,
          payoutId: row.payoutId,
          product: outcome.product,
          outcome: outcome.outcome,
          parkReason: outcome.outcome === "parked" ? outcome.reason : null,
          bookedFeePence: outcome.outcome === "booked" ? outcome.feePence : 0,
          bookedPayoutPence: outcome.outcome === "booked" ? outcome.payoutPence : 0,
          readAt: at,
        })
        .onConflictDoNothing()
        .returning({ id: accountingStripeBalanceTxn.balanceTransactionId });
      // Another run (earlier, or right now in another transaction) holds the row: it decided.
      if (!inserted) return "already_recorded";
      if (outcome.outcome !== "booked") return "recorded";
      const registry = new DrizzleAccountingDocumentRegistry(tx as unknown as Database, this.clock);
      const sourceEventRef = `stripe_balance_transaction:${row.stripeAccountId}:${row.id}`;
      for (const document of outcome.documents) {
        const registered = await registry.register({ document, sourceEventRef });
        if (!registered.ok) {
          throw new StripeLedgerRefusedError(registered.refusal.code, document.reference);
        }
        // A replay of a cancelled document (the migration was rolled back and applied again): it
        // is never sent, so the row must not say booked. Rolled back and parked for a person.
        if (!registered.value.created && registered.value.stored.record.status === "cancelled") {
          throw new CancelledReplay(document.reference);
        }
      }
      return "recorded";
    });
  }

  async advanceCursor(stripeAccountId: string, readThrough: Date): Promise<void> {
    const at = this.clock.now();
    await this.db
      .insert(accountingStripeCursor)
      .values({ stripeAccountId, readThrough, updatedAt: at })
      .onConflictDoUpdate({
        target: accountingStripeCursor.stripeAccountId,
        set: {
          readThrough: sql`greatest(${accountingStripeCursor.readThrough}, excluded.read_through)`,
          updatedAt: at,
        },
      });
  }
}

/**
 * The row written when a transaction is parked as unrecognised. The park may have been caused by
 * the id, type or currency failing the ledger's CHECKs, so every checked column is replaced by a
 * value that passes them (valid by construction): the id by a digest of the original (stable, so a
 * re-read finds the same row), the type and currency by placeholders, the source and payout by
 * nothing. Amounts and dates are kept.
 */
export function parkableRow(row: StripeBalanceRow): StripeBalanceRow {
  return {
    ...row,
    id: /^txn_[A-Za-z0-9]{1,48}$/.test(row.id)
      ? row.id
      : `txn_${createHash("sha256").update(row.id).digest("hex").slice(0, 48)}`,
    type: /^[a-z_]{1,64}$/.test(row.type) ? row.type : "unrecognised",
    currency: /^[a-z]{3}$/.test(row.currency) ? row.currency : "xxx",
    sourceId: null,
    payoutId: null,
  };
}

/** The day each kind is booked on, from the stored document. */
const DATE_FIELD = {
  payment: "receivedOn",
  expense: "spentOn",
  transfer: "transferredOn",
  bill_payment: "paidOn",
} as const;

/** Balance transaction types whose amount the payments flow books into clearing. */
const BOOKED_AS_PAYMENTS = ["charge", "payment"];

/** Reads behind the daily reconciliation report (see `IStripeReconciliationStore`). */
export class DrizzleStripeReconciliationStore implements IStripeReconciliationStore {
  constructor(private readonly db: Database) {}

  async dayTotals(
    entity: LegalEntity,
    day: string,
    target: { readonly provider: "books"; readonly mode: string },
  ): Promise<readonly DayKindTotals[]> {
    const d = accountingDocument;
    const docs = await this.db
      .select({
        kind: d.kind,
        registeredPence: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.state} <> 'cancelled'), 0)`,
        registeredCount: sql<string>`count(*) filter (where ${d.state} <> 'cancelled')`,
        issuedPence: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.state} = 'issued'), 0)`,
        issuedCount: sql<string>`count(*) filter (where ${d.state} = 'issued')`,
        notIssuedCount: sql<string>`count(*) filter (where ${d.state} in ${IN_FLIGHT_STATES})`,
        notIssuedPence: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.state} in ${IN_FLIGHT_STATES}), 0)`,
      })
      .from(d)
      .where(
        and(
          eq(d.legalEntity, entity),
          eq(d.targetProvider, target.provider),
          sql`${d.targetMode} = ${target.mode}`,
          inArray(d.kind, ["payment", "expense", "transfer"]),
          sql`${d.payload} ->> (case ${d.kind}
                when 'payment' then ${DATE_FIELD.payment}
                when 'expense' then ${DATE_FIELD.expense}
                else ${DATE_FIELD.transfer} end) = ${day}`,
        ),
      )
      .groupBy(d.kind);
    const t = accountingStripeBalanceTxn;
    const [ledger] = await this.db
      .select({
        feePence: sql<string>`coalesce(sum(${t.bookedFeePence}), 0)`,
        feeCount: sql<string>`count(*) filter (where ${t.bookedFeePence} > 0)`,
        payoutPence: sql<string>`coalesce(sum(${t.bookedPayoutPence}), 0)`,
        payoutCount: sql<string>`count(*) filter (where ${t.bookedPayoutPence} > 0)`,
      })
      .from(t)
      .where(
        and(eq(t.outcome, "booked"), inArray(t.product, productsOf(entity)), eq(t.createdOn, day)),
      );
    const byKind = new Map(docs.map((r) => [r.kind, r]));
    const of = (kind: "payment" | "expense" | "transfer") => byKind.get(kind);
    const books = (kind: "payment" | "expense" | "transfer") => ({
      booksPence: Number(of(kind)?.issuedPence ?? 0),
      booksCount: Number(of(kind)?.issuedCount ?? 0),
      notIssuedCount: Number(of(kind)?.notIssuedCount ?? 0),
      notIssuedPence: Number(of(kind)?.notIssuedPence ?? 0),
    });
    return [
      {
        kind: "payment",
        laxPence: Number(of("payment")?.registeredPence ?? 0),
        laxCount: Number(of("payment")?.registeredCount ?? 0),
        ...books("payment"),
      },
      {
        kind: "expense",
        laxPence: Number(ledger?.feePence ?? 0),
        laxCount: Number(ledger?.feeCount ?? 0),
        ...books("expense"),
      },
      {
        kind: "transfer",
        laxPence: Number(ledger?.payoutPence ?? 0),
        laxCount: Number(ledger?.payoutCount ?? 0),
        ...books("transfer"),
      },
    ];
  }

  async parkedOn(entity: LegalEntity, day: string): Promise<readonly ParkedBalanceTransaction[]> {
    const t = accountingStripeBalanceTxn;
    const a = accountingStripeAccount;
    // A parked row with no product (unattributable) belongs to the company whose account it is in.
    const rows = await this.db
      .select({
        stripeAccountId: t.stripeAccountId,
        balanceTransactionId: t.balanceTransactionId,
        type: t.type,
        reason: t.parkReason,
        amountPence: t.amountPence,
        feePence: t.feePence,
      })
      .from(t)
      .innerJoin(a, eq(a.stripeAccountId, t.stripeAccountId))
      .where(
        and(
          eq(t.outcome, "parked"),
          eq(t.createdOn, day),
          sql`coalesce(${t.product}, ${a.product}) in ${productsOf(entity)}`,
        ),
      )
      .orderBy(t.createdAtStripe, t.balanceTransactionId);
    return rows.map((r) => ({ ...r, reason: r.reason ?? "unknown" }));
  }

  async openings(entity: LegalEntity): Promise<readonly StripeAccountState[]> {
    const rows = await this.db
      .select(ACCOUNT_COLUMNS)
      .from(accountingStripeAccount)
      .leftJoin(
        accountingStripeCursor,
        eq(accountingStripeCursor.stripeAccountId, accountingStripeAccount.stripeAccountId),
      )
      .where(inArray(accountingStripeAccount.product, productsOf(entity)))
      .orderBy(accountingStripeAccount.stripeAccountId);
    return rows.map(toAccountState);
  }

  async clearingSince(
    entity: LegalEntity,
    since: string,
    through: string,
    target: { readonly provider: "books"; readonly mode: string },
  ): Promise<ClearingMovements> {
    const d = accountingDocument;
    const dateOf = sql`${d.payload} ->> (case ${d.kind}
      when 'payment' then ${DATE_FIELD.payment}
      when 'expense' then ${DATE_FIELD.expense}
      when 'bill_payment' then ${DATE_FIELD.bill_payment}
      else ${DATE_FIELD.transfer} end)`;
    const signed = sql`case ${d.kind} when 'payment' then ${d.grossPence} else -${d.grossPence} end`;
    const [row] = await this.db
      .select({
        payments: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.kind} = 'payment' and ${d.state} = 'issued'), 0)`,
        expenses: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.kind} = 'expense' and ${d.state} = 'issued'), 0)`,
        transfers: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.kind} = 'transfer' and ${d.state} = 'issued'), 0)`,
        billPayments: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.kind} = 'bill_payment' and ${d.state} = 'issued'), 0)`,
        billPaymentsNotIssued: sql<string>`coalesce(sum(${d.grossPence}) filter (where ${d.kind} = 'bill_payment' and ${d.state} in ${IN_FLIGHT_STATES}), 0)`,
        notIssued: sql<string>`coalesce(sum(${signed}) filter (where ${d.state} in ${IN_FLIGHT_STATES}), 0)`,
      })
      .from(d)
      .where(
        and(
          eq(d.legalEntity, entity),
          eq(d.targetProvider, target.provider),
          sql`${d.targetMode} = ${target.mode}`,
          inArray(d.kind, ["payment", "expense", "transfer", "bill_payment"]),
          sql`${dateOf} >= ${since} and ${dateOf} <= ${through}`,
        ),
      );
    return {
      paymentsPence: Number(row?.payments ?? 0),
      expensesPence: Number(row?.expenses ?? 0),
      transfersPence: Number(row?.transfers ?? 0),
      billPaymentsPence: Number(row?.billPayments ?? 0),
      billPaymentsNotIssuedPence: Number(row?.billPaymentsNotIssued ?? 0),
      notIssuedPence: Number(row?.notIssued ?? 0),
    };
  }

  async knownUnbooked(entity: LegalEntity): Promise<readonly UnbookedMovement[]> {
    const t = accountingStripeBalanceTxn;
    const a = accountingStripeAccount;
    // What the transaction moved (amount less fee), less what this job booked for it (a fee as an
    // expense, a payout as a transfer: both took money out), less a charge's amount (a payment).
    const pence = sql<string>`sum(${t.amountPence} - ${t.feePence} + ${t.bookedFeePence}
      + ${t.bookedPayoutPence} - case when ${inArray(t.type, BOOKED_AS_PAYMENTS)}
        then ${t.amountPence} else 0 end)`;
    const rows = await this.db
      .select({ type: t.type, pence })
      .from(t)
      .innerJoin(a, eq(a.stripeAccountId, t.stripeAccountId))
      .where(
        and(
          inArray(a.product, productsOf(entity)),
          inArray(t.outcome, ["booked", "nothing"]),
          sql`${t.createdOn} >= ${a.openingOn}`,
        ),
      )
      .groupBy(t.type)
      .having(sql`${pence} <> 0`)
      .orderBy(t.type);
    return rows.map((r) => ({ type: r.type, pence: Number(r.pence) }));
  }

  async heldTransferPence(entity: LegalEntity): Promise<number | null> {
    // Only Bid's seller payouts are LAX rows with a transfer still to make; Shop's are not yet.
    if (entity !== "london_auction_xchange") return null;
    const result = await this.db.execute<{ pence: string }>(sql`
      select coalesce(sum(round(net_amount * 100)), 0)::bigint as pence
        from payout where status in ('scheduled', 'transfer_blocked')
    `);
    return Number(result.rows[0]?.pence ?? 0);
  }

  async payoutTotals(
    entity: LegalEntity,
    day: string,
    target: { readonly provider: "books"; readonly mode: string },
  ): Promise<readonly PayoutKindTotals[]> {
    // The ledger side: each payout of the day, its LAX reference and what it owes (pence). Bid's
    // bill is dated the day the payout stopped taking lines (the day it was made, for a payout
    // whose bill was dated at creation) and is the payout's own version of it; a payout still open
    // or closed with nothing sent has no bill unless an earlier release raised one at creation. A
    // Shop payout is billed when it is paid.
    const billSource = sql`lower(p.id::text) || case when p.bill_version > 1 then '-' || p.bill_version::text else '' end`;
    const owed =
      entity === "london_auction_xchange"
        ? sql`
          select 'bill'::text as kind, 'LAX-BID-BILL-' || ${billSource} as reference,
                 round(p.net_amount * 100)::bigint as pence
            from payout p
           where (case when p.bill_at_creation or p.frozen_at is null then p.created_at
                       else p.frozen_at end at time zone 'Europe/London')::date = ${day}::date
             and p.net_amount > 0
             and (p.status not in ('scheduled', 'void')
                  or exists (select 1 from accounting_document b
                              where b.product = 'bid' and b.kind = 'bill' and b.state <> 'cancelled'
                                and b.lax_reference = 'LAX-BID-BILL-' || ${billSource}))
          union all
          select 'bill_payment', 'LAX-BID-BPAY-' || ${billSource},
                 round(p.net_amount * 100)::bigint
            from payout p
           where p.status = 'paid'
             and (p.processed_at at time zone 'Europe/London')::date = ${day}::date
             and p.net_amount > 0`
        : sql`
          select k.kind, prefix.p || lower(l.id::text) as reference, l.net_pence::bigint as pence
            from shop_payout_ledger l
           cross join (values ('bill'), ('bill_payment')) as k(kind)
           cross join lateral (select case k.kind when 'bill' then 'LAX-SHOP-BILL-'
                                 else 'LAX-SHOP-BPAY-' end as p) as prefix
           where l.status = 'paid' and l.payee_kind <> 'lax' and l.net_pence > 0
             and (l.paid_at at time zone 'Europe/London')::date = ${day}::date`;
    const product = entity === "london_auction_xchange" ? "bid" : "shop";
    const result = await this.db.execute<{
      kind: "bill" | "bill_payment";
      lax_pence: string;
      lax_count: string;
      books_pence: string;
      books_count: string;
      not_issued_pence: string;
      not_issued_count: string;
      parked_pence: string;
      parked_count: string;
      unmatched_count: string;
    }>(sql`
      with owed as (${owed})
      select k.kind,
             coalesce(sum(o.pence), 0) as lax_pence,
             count(o.reference) as lax_count,
             coalesce(sum(d.gross_pence) filter (where d.state = 'issued'), 0) as books_pence,
             count(d.id) filter (where d.state = 'issued') as books_count,
             coalesce(sum(d.gross_pence) filter (where d.state in ${IN_FLIGHT_STATES}), 0)
               as not_issued_pence,
             count(d.id) filter (where d.state in ${IN_FLIGHT_STATES}) as not_issued_count,
             coalesce(sum(d.gross_pence) filter (where d.state = 'needs_review'
               and d.needs_review_reason like 'accounting_parked_%'), 0) as parked_pence,
             count(d.id) filter (where d.state = 'needs_review'
               and d.needs_review_reason like 'accounting_parked_%') as parked_count,
             count(o.reference) filter (where d.id is null or d.gross_pence <> o.pence) as unmatched_count
        from (values ('bill'), ('bill_payment')) as k(kind)
        left join owed o on o.kind = k.kind
        left join accounting_document d
          on d.lax_reference = o.reference and d.kind = o.kind and d.product = ${product}
         and d.target_provider = ${target.provider} and d.target_mode = ${target.mode}
         and d.state <> 'cancelled'
       group by k.kind
       order by k.kind`);
    return result.rows.map((r) => ({
      kind: r.kind,
      laxPence: Number(r.lax_pence),
      laxCount: Number(r.lax_count),
      booksPence: Number(r.books_pence),
      booksCount: Number(r.books_count),
      notIssuedPence: Number(r.not_issued_pence),
      notIssuedCount: Number(r.not_issued_count),
      parkedPence: Number(r.parked_pence),
      parkedCount: Number(r.parked_count),
      unmatchedCount: Number(r.unmatched_count),
    }));
  }

  async saveReport(input: {
    readonly entity: LegalEntity;
    readonly day: string;
    readonly storageKey: string;
    readonly mismatches: number;
    readonly generatedAt: Date;
  }): Promise<void> {
    await this.db
      .insert(accountingReconciliationReport)
      .values({
        legalEntity: input.entity,
        reportDay: input.day,
        storageKey: input.storageKey,
        mismatches: input.mismatches,
        generatedAt: input.generatedAt,
      })
      .onConflictDoUpdate({
        target: [
          accountingReconciliationReport.legalEntity,
          accountingReconciliationReport.reportDay,
        ],
        set: {
          storageKey: input.storageKey,
          mismatches: input.mismatches,
          generatedAt: input.generatedAt,
        },
      });
  }
}
