import { randomInt, randomUUID } from "node:crypto";
import {
  type DestinationBinding,
  type PayoutBooking,
  bidPayoutSettledPolicy,
} from "@auction/accounting-domain";
import { createZohoBooksDryRunAdapter } from "@auction/accounting-zoho-books";
import {
  BID_ORG_ID,
  InMemoryAccounting,
  testOrgConfigs,
} from "@auction/accounting-zoho-books/testing";
import { type Database, closeDb, createDb } from "@auction/db";
import { accountingDocument, domainEvent } from "@auction/db/schema";
import { UnappliedMoneyRecorder } from "@auction/finance-runtime";
import {
  DrizzleAdminWorkItemsReader,
  DrizzlePayoutAccountingFactsReader,
  DrizzleStripeReconciliationStore,
  DrizzleTransactionRunner,
  DrizzleUnappliedMoneyReader,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkerDomainEventPublisher } from "../../lib/domain-event-publisher.js";
import { WorkerDomainEventSink } from "../../lib/worker-domain-event-sink.js";
import { holdAccountingTablesLock } from "../../testing/accounting-tables-lock.js";
import type { SenderPorts } from "./accounting-dispatch.js";
import { ACCOUNTING_EVENT_ROUTES, payoutEventRoutes } from "./accounting-event-routes.js";
import { AccountingPayoutBillReconcile } from "./accounting-payout-bill-reconcile.service.js";
import { AccountingProjection } from "./accounting-projection.service.js";
import { AccountingSender } from "./accounting-sender.service.js";
import { payoutReturnTaskOpener } from "./payout-return-task.js";

const OWNER_URL = process.env.DATABASE_URL;
const WORKER_URL = process.env.DATABASE_URL_WORKER;
const HAS_DB = Boolean(OWNER_URL);

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
/** The accountant's answer as a test gives it, to rehearse the path that sends. */
const ANSWERED: PayoutBooking = {
  owedTreatment: "margin_scheme",
  commission: "netted",
  basis: "principal",
};

/** Two lot sales on agreements: £1,000 at 15% + VAT and £250.55 at 10% + VAT. Fixture data only. */
const SALES = [
  { hammer: 100_000, bps: 1_500, commission: 15_000, vat: 3_000, net: 82_000 },
  { hammer: 25_055, bps: 1_000, commission: 2_506, vat: 501, net: 22_048 },
] as const;
const NET = 104_048;
const pounds = (pence: number) => (pence / 100).toFixed(2);

/** A London day of its own for each seeded payout, so the day's totals are only its own. */
let dayOffset = Math.floor(Math.random() * 3_000);
function uniqueDay(): Date {
  dayOffset += 1;
  return new Date(Date.UTC(2040, 0, 1, 12) + dayOffset * 86_400_000);
}

type BidPayoutSeed = {
  payoutId: string;
  sellerId: string;
  createdAt: Date;
};

/**
 * A Bid seller payout as settlement leaves it: two lot sales paid from their seller-terms
 * snapshots on signed agreements, the payout's ledger figures, and its sale lines.
 */
async function seedBidPayout(
  db: Database,
  options: { adjustment?: boolean } = {},
): Promise<BidPayoutSeed> {
  const tag = randomUUID().slice(0, 8);
  const userId = `payout-books-${tag}`;
  const one = async (query: ReturnType<typeof sql>) =>
    ((await db.execute<{ id: string }>(query)).rows[0]?.id ?? "") as string;
  await db.execute(sql`insert into "user" (id, name, email, created_at, updated_at)
    values (${userId}, 'Seller (fixture)', ${`${userId}@integration.test`}, now(), now())`);
  const sellerId =
    await one(sql`insert into legal_entity (kind, subkind, display_name, created_by_user_id)
    values ('organisation', 'gallery', ${`Gallery ${tag}`}, ${userId}) returning id`);
  const buyerId =
    await one(sql`insert into legal_entity (kind, subkind, display_name, created_by_user_id)
    values ('individual', 'private_collector', ${`Buyer ${tag}`}, ${userId}) returning id`);
  const saleId =
    await one(sql`insert into sale (title, start_time, end_time, created_by_legal_entity_id)
    values (${`Sale ${tag}`}, now(), now() + interval '1 day', ${sellerId}) returning id`);
  const createdAt = uniqueDay();
  const payoutId = await one(sql`insert into payout
      (legal_entity_id, period_start, period_end, gross_amount, platform_fee, stripe_fee, net_amount,
       hammer_amount, commission_amount, commission_vat_amount, created_at)
    values (${sellerId}, ${new Date(createdAt.getTime() - 7 * 86_400_000).toISOString()}::timestamptz,
       ${createdAt.toISOString()}::timestamptz, ${pounds(125_055 + (options.adjustment ? -500 : 0))},
       ${pounds(21_007)}, '0.00', ${pounds(NET + (options.adjustment ? -500 : 0))},
       ${pounds(125_055)}, ${pounds(17_506)}, ${pounds(3_501)}, ${createdAt.toISOString()}::timestamptz)
    returning id`);
  for (const [i, s] of SALES.entries()) {
    const lotId = await one(sql`insert into lot
        (sale_id, title, auction_type, starting_price, current_price, start_time, end_time, seller_legal_entity_id)
      values (${saleId}, ${`Lot ${i} ${tag}`}, 'english', 0, ${pounds(s.hammer)}, now(),
        now() + interval '1 day', ${sellerId}) returning id`);
    const paymentId = await one(sql`insert into payment
        (lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id, amount, platform_fee)
      values (${lotId}, ${userId}, ${buyerId}, ${sellerId}, ${pounds(s.hammer)}, 0) returning id`);
    const submissionId =
      await one(sql`insert into item_submission (legal_entity_id, title, converted_lot_id)
      values (${sellerId}, 'Consigned work', ${lotId}) returning id`);
    const agreementId = await one(sql`insert into consignment_agreement
        (submission_id, legal_entity_id, terms_version, commission_percent, accepted_at)
      values (${submissionId}, ${sellerId}, 'v1', ${(s.bps / 100).toFixed(2)}, now()) returning id`);
    const termsId = await one(sql`insert into sale_seller_terms
        (payment_id, lot_id, seller_legal_entity_id, agreement_id, basis, hammer_pence, premium_pence,
         commission_bps, commission_pence, commission_vat_treatment, commission_vat_bps,
         commission_vat_pence, seller_net_pence, rule_version)
      values (${paymentId}, ${lotId}, ${sellerId}, ${agreementId}, 'agreement', ${s.hammer}, 0,
        ${s.bps}, ${s.commission}, 'standard', 2000, ${s.vat}, ${s.net}, 'integration-v1')
      returning id`);
    await db.execute(sql`insert into payout_line (payout_id, payment_id, seller_terms_id, amount, kind)
      values (${payoutId}, ${paymentId}, ${termsId}, ${pounds(s.hammer)}, 'sale')`);
  }
  if (options.adjustment) {
    await db.execute(sql`insert into payout_line (payout_id, amount, kind, created_by_user_id, note)
      values (${payoutId}, '-5.00', 'adjustment', ${userId}, 'Fixture adjustment')`);
  }
  return { payoutId, sellerId, createdAt };
}

async function markBidPaid(db: Database, payoutId: string, throughStripe = true): Promise<Date> {
  const paidAt = uniqueDay();
  await db.execute(sql`update payout
       set status = 'paid', processed_at = ${paidAt.toISOString()}::timestamptz,
           stripe_transfer_id = ${throughStripe ? `tr_${randomUUID().replace(/-/g, "")}` : null}
     where id = ${payoutId}`);
  return paidAt;
}

/** A Shop artist payout for an original sold in the Shop, paid by a Connect transfer or by hand. */
async function seedShopPayout(
  db: Database,
  options: { throughStripe?: boolean; payeeKind?: "artist" | "lax"; refundedPence?: number } = {},
) {
  const refunded = options.refundedPence ?? 0;
  const tag = randomUUID().slice(0, 8);
  const one = async (query: ReturnType<typeof sql>) =>
    ((await db.execute<{ id: string }>(query)).rows[0]?.id ?? "") as string;
  const artistParty = await one(
    sql`insert into shop_party (display_name) values (${`Artist ${tag}`}) returning id`,
  );
  const buyerParty = await one(
    sql`insert into shop_party (display_name) values (${`Buyer ${tag}`}) returning id`,
  );
  const artist = await one(sql`insert into shop_artist (party_id, slug)
    values (${artistParty}, ${`artist-${tag}`}) returning id`);
  const artwork = await one(sql`insert into shop_artwork
      (artist_id, title, slug, eligible_for_edition_allocation, import_key)
    values (${artist}, ${`Work ${tag}`}, ${`payout-${tag}`}, false, ${`payout-${tag}`}) returning id`);
  const sale = await one(sql`insert into shop_original_sale
      (artwork_id, buyer_party_id, sale_price_pence, recorded_by_subject_id, status, invoice_issuer)
    values (${artwork}, ${buyerParty}, 45000, 'staff:integration', 'invoiced', 'stripe') returning id`);
  const createdAt = uniqueDay();
  const paidAt = new Date(createdAt.getTime() + 86_400_000);
  const payoutId = await one(sql`insert into shop_payout_ledger
      (original_sale_id, owner_party_id, gross_pence, deductions_pence, refunded_pence, net_pence,
       payout_due_at, status, source, payee_kind, paid_at, paid_reference, paid_by_subject_id,
       created_at)
    values (${sale}, ${artistParty}, 45000, 13500, ${refunded}, ${31500 - refunded}, ${paidAt.toISOString()}::timestamptz,
      'paid', 'original_sale', ${options.payeeKind ?? "artist"}, ${paidAt.toISOString()}::timestamptz,
      'free text staff wrote (fixture)',
      ${options.throughStripe === false ? "staff:integration" : "system:stripe-connect"},
      ${createdAt.toISOString()}::timestamptz)
    returning id`);
  return { payoutId, artistParty, sale, paidAt };
}

holdAccountingTablesLock({ beforeAll, afterAll });

describe.skipIf(!HAS_DB)(
  "Seller and artist payouts as Books bills (integration)",
  { timeout: 60_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const owner = createDb(OWNER_URL!);
    const worker = createDb(WORKER_URL || (OWNER_URL as string));
    const repos = createAccountingRepositories(worker, { now: () => new Date() });
    const payoutFacts = new DrizzlePayoutAccountingFactsReader(worker);
    let eventId = 9_000_000;

    afterAll(async () => {
      // Leave no parked payout document behind: other suites page "Needs a person".
      await owner.execute(sql`
        update accounting_document
           set state = 'cancelled', review_lookup = null, needs_review_reason = null
         where state = 'needs_review' and kind in ('bill', 'bill_payment')
           and needs_review_reason like 'accounting_parked_%payout%'`);
      await owner.execute(sql`
        update accounting_source_setting
           set xero_mode = case product when 'bid' then 'live' else 'off' end, books_mode = 'off'`);
      await closeDb(owner);
      await closeDb(worker);
    });

    beforeEach(async () => {
      await owner.execute(sql`
        update accounting_document
           set state = 'cancelled', lease_token = null, lease_expires_at = null, settles_at = null
         where state in ('pending', 'sending', 'failed', 'unknown')`);
    });

    async function aim(product: "bid" | "shop", mode: "dry_run" | "test_org") {
      await owner.execute(sql`
        update accounting_source_setting
           set xero_mode = 'off', books_mode = case product when ${product} then ${mode} else 'off' end`);
    }

    /** The projection as the worker builds it, or with the accountant's answers given. */
    const projection = (answered = false) =>
      new AccountingProjection({
        facts: {} as never,
        payoutFacts,
        settings: repos.settingReader,
        registry: repos.registry,
        books: {
          lookup: repos.lookup,
          creditNotes: repos.creditNotes,
          transitions: repos.transitions,
        },
        ...(answered
          ? {
              routes: {
                ...ACCOUNTING_EVENT_ROUTES,
                ...payoutEventRoutes({ bid: ANSWERED, shop: ANSWERED }),
              },
            }
          : {}),
      });

    const event = (eventType: string, aggregateId: string, payload: unknown = {}) => ({
      id: ++eventId,
      eventType,
      aggregateId,
      payload,
    });

    /**
     * The payout stops taking lines (its transfer started), as the transfer step leaves it, and the
     * `payout.bill_due` event it writes in the same transaction.
     */
    async function billDue(
      seed: { payoutId: string; sellerId: string },
      options: { net?: number; status?: "in_transit" | "failed" | "transfer_blocked" } = {},
    ) {
      const status = options.status ?? "in_transit";
      await owner.execute(sql`update payout
         set status = ${status},
             stripe_transfer_id = ${status === "in_transit" ? `tr_${randomUUID().replace(/-/g, "")}` : null}
       where id = ${seed.payoutId}`);
      return event("payout.bill_due", seed.payoutId, {
        legalEntityId: seed.sellerId,
        netAmount: pounds(options.net ?? NET),
        currency: "GBP",
        status,
      });
    }

    async function drain(
      mode: "dry_run" | "test_org",
      ports: SenderPorts,
      destinations: DestinationBinding,
    ) {
      let n = 0;
      const sender = new AccountingSender({
        workQueue: repos.workQueue,
        dueWork: repos.dueWork,
        transitions: repos.transitions,
        settings: repos.settingReader,
        portsByMode: { [mode]: ports },
        destinations,
        transientErrorPrefixes: [],
        newLeaseToken: () => `lease-${randomUUID()}-${++n}`,
        log,
      });
      for (let i = 0; i < 6; i += 1) await sender.tick();
    }

    const docsOf = (references: string[]) =>
      owner
        .select()
        .from(accountingDocument)
        .where(inArray(accountingDocument.laxReference, references))
        .orderBy(asc(accountingDocument.createdAt), asc(accountingDocument.laxReference));

    const bidRefs = (seed: { payoutId: string; sellerId: string }) => [
      `LAX-BID-CON-vendor-${seed.sellerId}`,
      `LAX-BID-BILL-${seed.payoutId}`,
      `LAX-BID-BPAY-${seed.payoutId}`,
    ];

    it("reads a Bid payout as the worker role, its bill to the penny of the payout ledger", async () => {
      const seed = await seedBidPayout(owner);
      const read = await payoutFacts.bidPayout(seed.payoutId);
      if (read.status !== "ready") throw new Error(read.reason);
      expect(read.facts).toMatchObject({
        payoutId: seed.payoutId,
        seller: { id: seed.sellerId },
        grossPence: 125_055,
        platformFeePence: 21_007,
        stripeFeePence: 0,
        netPence: NET,
        otherLines: 0,
        paid: null,
      });
      expect(
        read.facts.sales.map((s) => [
          s.hammerPence,
          s.commissionPence,
          s.commissionVatPence,
          s.sellerNetPence,
        ]),
      ).toEqual(SALES.map((s) => [s.hammer, s.commission, s.vat, s.net]));
    });

    describe("a snapshot line is itemised only when it checks out", () => {
      const unmapped = async (change: (payoutId: string, sellerId: string) => Promise<void>) => {
        const seed = await seedBidPayout(owner);
        await change(seed.payoutId, seed.sellerId);
        const read = await payoutFacts.bidPayout(seed.payoutId);
        if (read.status !== "ready") throw new Error(read.reason);
        // One sale line is left out of the itemisation, so the payout is parked for a person.
        expect([read.facts.sales.length, read.facts.otherLines]).toEqual([SALES.length - 1, 1]);
        return seed;
      };
      // The table's triggers refuse to change an agreement row, so a mismatch is set by hand as the
      // owner, as a snapshot written by a faulty release would be. (A snapshot with another basis,
      // or an agreement basis with no agreement, is already refused by the table's own CHECKs.)
      const asFaulty = (statement: ReturnType<typeof sql>) =>
        owner.transaction(async (tx) => {
          await tx.execute(sql`set local session_replication_role = replica`);
          await tx.execute(statement);
        });
      const firstTerms = (payoutId: string) => sql`(select seller_terms_id from payout_line
        where payout_id = ${payoutId} and kind = 'sale' order by created_at, id limit 1)`;

      it("another legal entity's snapshot is not itemised", async () => {
        await unmapped(async (payoutId) => {
          const other = (
            await owner.execute<{ id: string }>(sql`insert into legal_entity
              (kind, subkind, display_name, created_by_user_id)
              select 'organisation', 'gallery', 'Other seller (fixture)', created_by_user_id
                from legal_entity where id = (select legal_entity_id from payout where id = ${payoutId})
              returning id`)
          ).rows[0]?.id;
          await asFaulty(sql`update sale_seller_terms set seller_legal_entity_id = ${other}
            where id = ${firstTerms(payoutId)}`);
        });
      });

      it("commission VAT that disagrees with its rate is not itemised", async () => {
        await unmapped(async (payoutId) => {
          await asFaulty(sql`update sale_seller_terms set commission_vat_bps = 1000
            where id = ${firstTerms(payoutId)}`);
        });
      });
    });

    it("parks the bill and its payment in dry run while the accountant has not answered; nothing is sent", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      expect(await projection().project(await billDue(seed))).toMatchObject({
        created: 2,
        parked: 1,
      });
      await markBidPaid(owner, seed.payoutId);
      expect(await projection().project(event("payout.paid", seed.payoutId))).toMatchObject({
        created: 1,
        replayed: 2,
        parked: 1,
      });
      await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
      const docs = await docsOf(bidRefs(seed));
      expect(docs.map((d) => [d.kind, d.state, d.needsReviewReason, d.grossPence])).toEqual([
        ["contact", "issued", null, 0],
        ["bill", "needs_review", "accounting_parked_seller_payout_treatment", NET],
        ["bill_payment", "needs_review", "accounting_parked_seller_payout_treatment", NET],
      ]);
      // The parked rows read back through the domain's rules: a valid document, kept for a person.
      for (const ref of bidRefs(seed).slice(1)) {
        const found = await repos.lookup.findByReference("bid", ref, {
          provider: "books",
          mode: "dry_run",
        });
        expect(found.ok && found.value?.document.reference).toBe(ref);
      }
    });

    it("api_app cannot release a parked payout document, even unchanged", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      await projection().project(await billDue(seed));
      const [bill] = await docsOf([`LAX-BID-BILL-${seed.payoutId}`]);
      if (!bill) throw new Error("no bill");
      const refused = await owner
        .transaction(async (tx) => {
          await tx.execute(sql`set local role api_app`);
          await tx.execute(sql`update accounting_document
               set state = 'pending', review_lookup = null, needs_review_reason = null
             where id = ${bill.id}`);
        })
        .then(() => null)
        .catch(
          (e: { cause?: { code?: string }; code?: string }) => e.cause?.code ?? e.code ?? "thrown",
        );
      expect(refused).toBe("42501");
      const [still] = await docsOf([`LAX-BID-BILL-${seed.payoutId}`]);
      expect(still?.state).toBe("needs_review");
    });

    it("once answered, rehearses vendor, bill and payment in dry run: the ledger's figures, once each", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      // Six projectors at once, then a redelivery: one document each.
      const due = await billDue(seed);
      await Promise.all(Array.from({ length: 6 }, () => projection(true).project(due)));
      // The bill is there, so a redelivery raises nothing more.
      expect(await projection(true).project(due)).toEqual({
        outcome: "skipped",
        reason: "payout_bill_already_raised",
      });
      await markBidPaid(owner, seed.payoutId);
      await Promise.all(
        Array.from({ length: 6 }, () =>
          projection(true).project(event("payout.paid", seed.payoutId)),
        ),
      );
      await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
      const docs = await docsOf(bidRefs(seed));
      expect(
        docs.map((d) => [d.kind, d.legalEntity, d.targetMode, d.state, d.providerNumber]),
      ).toEqual([
        ["contact", "london_auction_xchange", "dry_run", "issued", "DRY-RUN"],
        ["bill", "london_auction_xchange", "dry_run", "issued", "DRY-RUN"],
        ["bill_payment", "london_auction_xchange", "dry_run", "issued", "DRY-RUN"],
      ]);
      const [, bill, payment] = docs;
      // To the penny: the bill is the payout's net, line by line the sales' seller nets.
      expect([bill?.grossPence, bill?.vatPence, payment?.grossPence]).toEqual([NET, 0, NET]);
      const lines = (bill?.payload as { lines: { unitNetPence: number }[] }).lines;
      expect(lines.map((l) => l.unitNetPence)).toEqual(SALES.map((s) => s.net));
      // The commission split: what the seller is owed plus what LAX kept is the hammer.
      const kept = SALES.reduce((n, s) => n + s.commission + s.vat, 0);
      expect((bill?.grossPence ?? 0) + kept).toBe(125_055);
      expect(payment?.payload).toMatchObject({
        billReference: `LAX-BID-BILL-${seed.payoutId}`,
        contactReference: `LAX-BID-CON-vendor-${seed.sellerId}`,
        paidFrom: "stripe_clearing",
        amountPence: NET,
      });
      expect(payment?.providerId).toBe(`dry-run:LAX-BID-BPAY-${seed.payoutId}`);
    });

    describe("the bill is raised once, when the payout stops taking lines", () => {
      /** A bill raised when the payout was created, as a release before this change did. */
      async function legacyCreationBill(seed: { payoutId: string }) {
        const read = await payoutFacts.bidPayout(seed.payoutId);
        if (read.status !== "ready") throw new Error(read.reason);
        const projected = bidPayoutSettledPolicy(ANSWERED)(read.facts);
        if (!projected.ok) throw new Error(projected.refusal.message);
        for (const document of projected.value.documents) {
          const registered = await repos.registry.register({
            document,
            sourceEventRef: "domain_event:legacy-creation",
          });
          if (!registered.ok) throw new Error(registered.refusal.message);
        }
      }
      const bills = async (seed: { payoutId: string }) =>
        (await docsOf([`LAX-BID-BILL-${seed.payoutId}`])).map((d) => [d.kind, d.grossPence]);

      it("raises no bill when the payout is created: its creation event reaches nobody in the books", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        expect(
          await projection(true).project(event("payout.settlement_created", seed.payoutId)),
        ).toEqual({ outcome: "skipped", reason: "not_an_accounting_event" });
        expect(await bills(seed)).toEqual([]);
      });

      it("raises the bill for each stopping status, with the figures at that moment", async () => {
        await aim("bid", "dry_run");
        for (const status of ["in_transit", "failed", "transfer_blocked"] as const) {
          const seed = await seedBidPayout(owner);
          expect(await projection(true).project(await billDue(seed, { status }))).toMatchObject({
            outcome: "projected",
            created: 2,
          });
          expect(await bills(seed)).toEqual([["bill", NET]]);
        }
      });

      it("raises nothing while the payout is still open or was closed with nothing sent", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        const due = event("payout.bill_due", seed.payoutId, {
          legalEntityId: seed.sellerId,
          netAmount: pounds(NET),
          currency: "GBP",
          status: "in_transit",
        });
        // Still scheduled: a transfer that was only attempted, or an event ahead of its commit.
        expect(await projection(true).project(due)).toEqual({
          outcome: "skipped",
          reason: "payout_not_final",
        });
        await owner.execute(sql`update payout set status = 'void' where id = ${seed.payoutId}`);
        expect(await projection(true).project(due)).toEqual({
          outcome: "skipped",
          reason: "payout_not_final",
        });
        expect(await bills(seed)).toEqual([]);
      });

      it("never raises a second bill: a repeated, retried or concurrent event finds the first", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        const due = await billDue(seed);
        await Promise.all(Array.from({ length: 8 }, () => projection(true).project(due)));
        // A staff retry later: the payout is failed, then in transit again, and says so again.
        await owner.execute(sql`update payout set status = 'failed' where id = ${seed.payoutId}`);
        const retry = await billDue(seed);
        await Promise.all([
          projection(true).project(retry),
          projection(true).project(due),
          projection(true).project(retry),
        ]);
        expect(await bills(seed)).toEqual([["bill", NET]]);
        expect(await projection(true).project(retry)).toEqual({
          outcome: "skipped",
          reason: "payout_bill_already_raised",
        });
      });

      it("leaves a payout that was billed when created alone, even if its figures moved since", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        await legacyCreationBill(seed);
        // A line joined the open payout after its bill was registered, then its transfer started.
        await owner.execute(sql`insert into payout_line (payout_id, amount, kind, created_by_user_id, note)
          select ${seed.payoutId}, '-1.00', 'adjustment', created_by_user_id, 'Fixture'
            from legal_entity where id = ${seed.sellerId}`);
        await owner.execute(sql`update payout set gross_amount = gross_amount - 1, net_amount = net_amount - 1
          where id = ${seed.payoutId}`);
        const due = await billDue(seed, { net: NET - 100 });
        expect(await projection(true).project(due)).toEqual({
          outcome: "skipped",
          reason: "payout_bill_already_raised",
        });
        // The bill it already has stands, unchanged.
        expect(await bills(seed)).toEqual([["bill", NET]]);
      });

      it("refuses, for a person, a stored net that is not the one the event named", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        await expect(
          projection(true).project(await billDue(seed, { net: NET + 1 })),
        ).rejects.toThrow(/accounting_payout_figures_changed/);
        expect(await bills(seed)).toEqual([]);
      });

      it("refuses, for a person, a bill that was cancelled: no new bill, no payment attached to it", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        await legacyCreationBill(seed);
        await owner.execute(sql`update accounting_document set state = 'cancelled'
          where lax_reference = ${`LAX-BID-BILL-${seed.payoutId}`}`);

        await expect(projection(true).project(await billDue(seed))).rejects.toMatchObject({
          code: "payout_bill_cancelled",
          retryable: false,
        });
        await markBidPaid(owner, seed.payoutId);
        await expect(
          projection(true).project(event("payout.paid", seed.payoutId)),
        ).rejects.toMatchObject({ code: "payout_bill_cancelled", retryable: false });
        const docs = await docsOf(bidRefs(seed));
        expect(docs.map((d) => [d.kind, d.state])).toEqual([
          ["contact", "pending"],
          ["bill", "cancelled"],
        ]);
      });

      it("a bill event and a paid event racing give one bill, with the one payment attached to it", async () => {
        await aim("bid", "dry_run");
        for (let round = 0; round < 3; round += 1) {
          const seed = await seedBidPayout(owner);
          const due = await billDue(seed);
          await markBidPaid(owner, seed.payoutId);
          const paid = event("payout.paid", seed.payoutId);
          await Promise.all([projection(true).project(due), projection(true).project(paid)]);
          const docs = await docsOf(bidRefs(seed));
          expect(docs.map((d) => d.kind)).toEqual(["contact", "bill", "bill_payment"]);
          expect(docs[2]?.payload).toMatchObject({
            billReference: `LAX-BID-BILL-${seed.payoutId}`,
          });
        }
      });

      it("makes up a missing announcement only for what happened after the switch, once", async () => {
        await aim("bid", "dry_run");
        // The switch last moved ten days ago: the books project what happens from then on.
        await owner.execute(sql`update accounting_source_setting
          set updated_at = now() - interval '10 days' where product = 'bid'`);
        const seeded = async (status: string, daysAgo: number) => {
          const seed = await seedBidPayout(owner);
          await owner.execute(sql`update payout
            set status = ${status}, created_at = now() - make_interval(days => ${daysAgo})
            where id = ${seed.payoutId}`);
          return seed;
        };
        const failedAfter = await seeded("failed", 5);
        const inTransitAfter = await seeded("in_transit", 4);
        const blockedAfter = await seeded("transfer_blocked", 3);
        const inTransitBefore = await seeded("in_transit", 20);
        const failedBefore = await seeded("failed", 30);
        const paidBefore = await seeded("paid", 20);
        const paidAfter = await seeded("paid", 5);
        const reversedBefore = await seeded("reversed", 20);
        const reversedAfter = await seeded("reversed", 5);
        const openAfter = await seeded("scheduled", 5);
        const announce = async () => {
          const published: string[] = [];
          const reconcile = new AccountingPayoutBillReconcile({
            payouts: payoutFacts,
            events: {
              publish: async (input) => {
                published.push(input.aggregateId);
                await owner.insert(domainEvent).values({
                  aggregateType: input.aggregateType,
                  aggregateId: input.aggregateId,
                  eventType: input.eventType,
                  payload: input.payload,
                  producer: "apps/worker",
                  schemaVersion: 1,
                });
              },
            },
            now: () => new Date(),
            log: { info: () => {} },
            batch: 1_000,
          });
          await reconcile.tick();
          return published;
        };

        const first = await announce();
        for (const announced of [failedAfter, inTransitAfter, blockedAfter]) {
          expect(first).toContain(announced.payoutId);
        }
        // Nothing from before the switch, nothing already paid or reversed, nothing still open.
        for (const left of [
          inTransitBefore,
          failedBefore,
          paidBefore,
          paidAfter,
          reversedBefore,
          reversedAfter,
          openAfter,
        ]) {
          expect(first).not.toContain(left.payoutId);
        }
        // Once announced a payout is never listed again.
        const second = await announce();
        for (const announced of [failedAfter, inTransitAfter, blockedAfter]) {
          expect(second).not.toContain(announced.payoutId);
        }
        const [stored] = await owner
          .select()
          .from(domainEvent)
          .where(
            and(
              eq(domainEvent.aggregateId, failedAfter.payoutId),
              eq(domainEvent.eventType, "payout.bill_due"),
            ),
          );
        // The books raise its bill from that event, once, however often it is delivered.
        const due = event("payout.bill_due", failedAfter.payoutId, stored?.payload);
        await Promise.all([projection(true).project(due), projection(true).project(due)]);
        expect(await bills(failedAfter)).toEqual([["bill", NET]]);
        for (const none of [paidBefore, reversedBefore, inTransitBefore]) {
          expect(await bills(none)).toEqual([]);
        }
      });

      it("raises the bill with its payment when the payout is paid straight from open", async () => {
        await aim("bid", "dry_run");
        const seed = await seedBidPayout(owner);
        await markBidPaid(owner, seed.payoutId, false);
        expect(await projection(true).project(event("payout.paid", seed.payoutId))).toMatchObject({
          outcome: "projected",
          created: 3,
        });
        expect(await bills(seed)).toEqual([["bill", NET]]);
        // Nothing more when the payout's own bill event arrives afterwards.
        expect(await projection(true).project(await billDue(seed, { status: "failed" }))).toEqual({
          outcome: "skipped",
          reason: "payout_bill_already_raised",
        });
      });

      describe("a bill's date and its version", () => {
        const dayOf = (instant: Date) => instant.toISOString().slice(0, 10);
        const billOf = async (reference: string) =>
          (await docsOf([reference])).find((d) => d.kind === "bill");

        /** A payout made for the open-payout model: dated by its freeze day, frozen on `day`. */
        async function frozenOn(seed: { payoutId: string }, day: Date) {
          await owner.execute(sql`update payout
             set status = 'in_transit', bill_at_creation = false,
                 frozen_at = ${day.toISOString()}::timestamptz
           where id = ${seed.payoutId}`);
        }

        it("dates the bill the day the payout stopped taking lines, not the day it was made", async () => {
          await aim("bid", "dry_run");
          const seed = await seedBidPayout(owner);
          const frozen = uniqueDay();
          await frozenOn(seed, frozen);
          const due = await billDue(seed);
          await projection(true).project(due);
          const bill = await billOf(`LAX-BID-BILL-${seed.payoutId}`);
          expect(bill?.payload).toMatchObject({ issuedOn: dayOf(frozen), dueOn: dayOf(frozen) });
          expect(dayOf(frozen)).not.toBe(dayOf(seed.createdAt));
        });

        it("rebuilds the same bill when the payout is paid, so the payment attaches", async () => {
          await aim("bid", "dry_run");
          const seed = await seedBidPayout(owner);
          await frozenOn(seed, uniqueDay());
          await projection(true).project(await billDue(seed));
          await markBidPaid(owner, seed.payoutId);
          expect(await projection(true).project(event("payout.paid", seed.payoutId))).toMatchObject(
            { outcome: "projected" },
          );
          const docs = await docsOf(bidRefs(seed));
          expect(docs.map((d) => d.kind)).toEqual(["contact", "bill", "bill_payment"]);
        });

        it("keeps a bill raised when the payout was created dated that day, whenever the payout leaves open", async () => {
          await aim("bid", "dry_run");
          const seed = await seedBidPayout(owner);
          await legacyCreationBill(seed);
          const created = await billOf(`LAX-BID-BILL-${seed.payoutId}`);
          // It leaves open much later and the release stamps the freeze moment: the bill is not
          // rebuilt by that day, so its payment still finds an identical bill.
          await owner.execute(sql`update payout
             set status = 'in_transit', frozen_at = now() where id = ${seed.payoutId}`);
          await markBidPaid(owner, seed.payoutId);
          expect(await projection(true).project(event("payout.paid", seed.payoutId))).toMatchObject(
            { outcome: "projected" },
          );
          const docs = await docsOf(bidRefs(seed));
          expect(docs.map((d) => d.kind)).toEqual(["contact", "bill", "bill_payment"]);
          expect(docs[1]?.payload).toEqual(created?.payload);
        });

        it("raises a second bill under a new reference when the first was cancelled, and pays that one", async () => {
          await aim("bid", "dry_run");
          const seed = await seedBidPayout(owner);
          // The creation bill (version 1) was registered, then cancelled before it was sent.
          const first = await payoutFacts.bidPayout(seed.payoutId);
          if (first.status !== "ready") throw new Error(first.reason);
          const projected = bidPayoutSettledPolicy(ANSWERED)({ ...first.facts, billVersion: 1 });
          if (!projected.ok) throw new Error(projected.refusal.message);
          for (const document of projected.value.documents) {
            await repos.registry.register({ document, sourceEventRef: "domain_event:creation" });
          }
          await owner.execute(sql`update accounting_document set state = 'cancelled'
            where lax_reference = ${`LAX-BID-BILL-${seed.payoutId}`}`);
          // The reviewed backfill raised the version and moved the bill to its freeze day.
          await owner.execute(sql`update payout set bill_version = 2, bill_at_creation = false
            where id = ${seed.payoutId}`);
          const frozen = uniqueDay();
          await frozenOn(seed, frozen);

          expect(await projection(true).project(await billDue(seed))).toMatchObject({
            outcome: "projected",
          });
          const second = await billOf(`LAX-BID-BILL-${seed.payoutId}-2`);
          expect(second?.state).not.toBe("cancelled");
          expect(second?.grossPence).toBe(NET);
          expect(second?.payload).toMatchObject({ issuedOn: dayOf(frozen) });

          await markBidPaid(owner, seed.payoutId);
          expect(await projection(true).project(event("payout.paid", seed.payoutId))).toMatchObject(
            { outcome: "projected" },
          );
          const payment = (
            await docsOf([`LAX-BID-BPAY-${seed.payoutId}-2`, `LAX-BID-BPAY-${seed.payoutId}`])
          ).find((d) => d.kind === "bill_payment");
          expect(payment?.laxReference).toBe(`LAX-BID-BPAY-${seed.payoutId}-2`);
          expect(payment?.payload).toMatchObject({
            billReference: `LAX-BID-BILL-${seed.payoutId}-2`,
          });
          // The cancelled first bill stays as it was.
          expect((await billOf(`LAX-BID-BILL-${seed.payoutId}`))?.state).toBe("cancelled");
        });

        it("reconciles a payout on its freeze day and its version's references, not its creation day", async () => {
          await aim("bid", "dry_run");
          const store = new DrizzleStripeReconciliationStore(worker);
          const target = { provider: "books", mode: "dry_run" } as const;
          const seed = await seedBidPayout(owner);
          const frozen = uniqueDay();
          await frozenOn(seed, frozen);
          await owner.execute(sql`update payout set bill_version = 2 where id = ${seed.payoutId}`);
          const created = dayOf(seed.createdAt);
          const frozenDay = dayOf(frozen);

          // Still open: no bill is expected on either day.
          await owner.execute(sql`update payout set status = 'scheduled', frozen_at = null
            where id = ${seed.payoutId}`);
          for (const day of [created, frozenDay]) {
            const totals = await store.payoutTotals("london_auction_xchange", day, target);
            expect(totals.find((t) => t.kind === "bill")?.laxCount).toBe(0);
          }
          // Frozen: expected on the freeze day only, and matched once its version-2 bill is there.
          await owner.execute(sql`update payout
             set status = 'in_transit', frozen_at = ${frozen.toISOString()}::timestamptz
           where id = ${seed.payoutId}`);
          const onCreation = await store.payoutTotals("london_auction_xchange", created, target);
          expect(onCreation.find((t) => t.kind === "bill")?.laxCount).toBe(0);
          const due = event("payout.bill_due", seed.payoutId, {
            legalEntityId: seed.sellerId,
            netAmount: pounds(NET),
            currency: "GBP",
            status: "in_transit",
          });
          const onFreeze = await store.payoutTotals("london_auction_xchange", frozenDay, target);
          expect(onFreeze.find((t) => t.kind === "bill")).toMatchObject({
            laxCount: 1,
            unmatchedCount: 1,
          });
          await projection(true).project(due);
          await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
          const matched = await store.payoutTotals("london_auction_xchange", frozenDay, target);
          expect(matched.find((t) => t.kind === "bill")).toMatchObject({
            laxCount: 1,
            booksCount: 1,
            unmatchedCount: 0,
          });
        });

        it("still expects the bill of an open payout that was billed when it was created", async () => {
          await aim("bid", "dry_run");
          const store = new DrizzleStripeReconciliationStore(worker);
          const target = { provider: "books", mode: "dry_run" } as const;
          const seed = await seedBidPayout(owner);
          await legacyCreationBill(seed);
          const totals = await store.payoutTotals(
            "london_auction_xchange",
            dayOf(seed.createdAt),
            target,
          );
          expect(totals.find((t) => t.kind === "bill")?.laxCount).toBe(1);
        });

        it("windows the missing-announcement step on the freeze moment, not the creation moment", async () => {
          await aim("bid", "dry_run");
          await owner.execute(sql`update accounting_source_setting
            set updated_at = now() - interval '10 days' where product = 'bid'`);
          // Made before the switch moved, frozen after it: it is announced.
          const seed = await seedBidPayout(owner);
          await owner.execute(sql`update payout
             set status = 'in_transit', bill_at_creation = false,
                 created_at = now() - interval '30 days', frozen_at = now() - interval '2 days'
           where id = ${seed.payoutId}`);
          const gaps = await payoutFacts.payoutsWithoutBillDue(
            new Date(Date.now() - 20 * 86_400_000),
            1_000,
          );
          expect(gaps.map((g) => g.payoutId)).toContain(seed.payoutId);
          // Frozen before the switch moved: left to a deliberate backfill.
          await owner.execute(sql`update payout set frozen_at = now() - interval '15 days'
            where id = ${seed.payoutId}`);
          const later = await payoutFacts.payoutsWithoutBillDue(
            new Date(Date.now() - 20 * 86_400_000),
            1_000,
          );
          expect(later.map((g) => g.payoutId)).not.toContain(seed.payoutId);
        });
      });
    });

    it("dry run makes no Books call: an adapter that would reach an organisation is never used", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      await projection(true).project(await billDue(seed));
      await markBidPaid(owner, seed.payoutId);
      await projection(true).project(event("payout.paid", seed.payoutId));
      // A writing fake handed to the dry run: it names the Books organisation it stands for.
      const books = new InMemoryAccounting({ firstProviderId: 8_100_000_000_001 });
      const vendor = vi.spyOn(books.vendors, "upsertVendor");
      const bills = vi.spyOn(books.bills, "issueBill");
      const payments = vi.spyOn(books.billPayments, "recordBillPayment");
      await drain("dry_run", books, {});
      expect([
        vendor.mock.calls.length,
        bills.mock.calls.length,
        payments.mock.calls.length,
      ]).toEqual([0, 0, 0]);
      const docs = await docsOf(bidRefs(seed));
      expect(docs.every((d) => d.state !== "issued")).toBe(true);
    });

    it("in the test organisation the payee is a supplier: the bill and its payment land on it", async () => {
      await aim("bid", "test_org");
      const seed = await seedBidPayout(owner);
      await projection(true).project(await billDue(seed));
      await markBidPaid(owner, seed.payoutId);
      await projection(true).project(event("payout.paid", seed.payoutId));
      const books = new InMemoryAccounting({ firstProviderId: 8_200_000_000_001 });
      await drain("test_org", books, { test_org: { bid: BID_ORG_ID } });
      const docs = await docsOf(bidRefs(seed));
      expect(docs.map((d) => [d.kind, d.targetMode, d.state, d.lastErrorClass])).toEqual([
        ["contact", "test_org", "issued", null],
        ["bill", "test_org", "issued", null],
        ["bill_payment", "test_org", "issued", null],
      ]);
      const [, bill, payment] = docs;
      if (!bill || !payment) throw new Error("documents missing");
      // Found in the fake Books as sent: the bill for the payout's net, its payment the same.
      for (const doc of [bill, payment]) {
        const found = await books.lookup.findDocument(
          doc.payload as unknown as Parameters<typeof books.lookup.findDocument>[0],
        );
        expect(found).toMatchObject({ status: "found", totals: { grossPence: NET } });
      }
    });

    it("bills a payout holding an adjustment whole, parked for a person", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner, { adjustment: true });
      await projection(true).project(await billDue(seed, { net: NET - 500 }));
      const [bill] = await docsOf([`LAX-BID-BILL-${seed.payoutId}`]);
      expect([bill?.state, bill?.needsReviewReason, bill?.grossPence]).toEqual([
        "needs_review",
        "accounting_parked_payout_lines_unmapped",
        NET - 500,
      ]);
    });

    it("parks the payment of a payout paid outside Stripe; the bill still goes", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      await markBidPaid(owner, seed.payoutId, false);
      await projection(true).project(event("payout.paid", seed.payoutId));
      await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
      const docs = await docsOf(bidRefs(seed));
      expect(docs.map((d) => [d.kind, d.state, d.needsReviewReason])).toEqual([
        ["contact", "issued", null],
        ["bill", "issued", null],
        ["bill_payment", "needs_review", "accounting_parked_payout_paid_outside_stripe"],
      ]);
    });

    it("refuses, for a person, a payment whose payout's figures changed after its bill was registered", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      await projection(true).project(await billDue(seed));
      await owner.execute(sql`insert into payout_line (payout_id, amount, kind, created_by_user_id, note)
        select ${seed.payoutId}, '-1.00', 'adjustment', created_by_user_id, 'Fixture'
          from legal_entity where id = ${seed.sellerId}`);
      await owner.execute(sql`update payout set gross_amount = gross_amount - 1, net_amount = net_amount - 1
        where id = ${seed.payoutId}`);
      await markBidPaid(owner, seed.payoutId);
      await expect(projection(true).project(event("payout.paid", seed.payoutId))).rejects.toThrow(
        /accounting_projection_refused/,
      );
      const docs = await docsOf(bidRefs(seed));
      expect(docs.map((d) => [d.kind, d.grossPence])).toEqual([
        ["contact", 0],
        ["bill", NET],
      ]);
    });

    it("books a Shop artist payout: the row's net, paid from clearing; parked until answered", async () => {
      await aim("shop", "dry_run");
      const parked = await seedShopPayout(owner);
      const paidEvent = (id: string) =>
        event("shop.payout.paid", id, { schemaVersion: 1, payoutId: id, paidReference: "x" });
      expect(await projection().project(paidEvent(parked.payoutId))).toMatchObject({
        created: 3,
        parked: 2,
      });
      const answered = await seedShopPayout(owner);
      expect(await projection(true).project(paidEvent(answered.payoutId))).toMatchObject({
        created: 3,
        parked: 0,
      });
      await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
      const docs = await docsOf([
        `LAX-SHOP-CON-vendor-${answered.artistParty}`,
        `LAX-SHOP-BILL-${answered.payoutId}`,
        `LAX-SHOP-BPAY-${answered.payoutId}`,
      ]);
      expect(docs.map((d) => [d.kind, d.legalEntity, d.state, d.grossPence])).toEqual([
        ["contact", "london_art_exchange", "issued", 0],
        ["bill", "london_art_exchange", "issued", 31_500],
        ["bill_payment", "london_art_exchange", "issued", 31_500],
      ]);
      const [held] = await docsOf([`LAX-SHOP-BILL-${parked.payoutId}`]);
      expect(held?.needsReviewReason).toBe("accounting_parked_artist_payout_treatment");
      // Marked paid by staff: the payment is parked, never sent.
      const byHand = await seedShopPayout(owner, { throughStripe: false });
      await projection(true).project(paidEvent(byHand.payoutId));
      const [payment] = await docsOf([`LAX-SHOP-BPAY-${byHand.payoutId}`]);
      expect(payment?.needsReviewReason).toBe("accounting_parked_payout_paid_outside_stripe");
      // LAX's own stock owes no one: nothing is booked.
      const own = await seedShopPayout(owner, { payeeKind: "lax" });
      expect(await projection(true).project(paidEvent(own.payoutId))).toEqual({
        outcome: "skipped",
        reason: "lax_own_stock",
      });
      if (WORKER_URL) {
        const denied = await worker
          .execute(sql`select paid_reference from shop_payout_ledger where id = ${parked.payoutId}`)
          .then(() => null)
          .catch((e: { cause?: { code?: string } }) => e.cause?.code ?? "thrown");
        expect(denied).toBe("42501");
      }
    });

    it("bills a refunded Shop payout at its net and says what was refunded", async () => {
      await aim("shop", "dry_run");
      const refunded = await seedShopPayout(owner, { refundedPence: 6_000 });
      expect(await payoutFacts.shopArtistPayout(refunded.payoutId)).toMatchObject({
        status: "ready",
        facts: {
          grossPence: 45_000,
          deductionsPence: 13_500,
          refundedPence: 6_000,
          netPence: 25_500,
        },
      });
      const paid = await projection(true).project(
        event("shop.payout.paid", refunded.payoutId, {
          schemaVersion: 1,
          payoutId: refunded.payoutId,
          paidReference: "x",
        }),
      );
      expect(paid).toMatchObject({ created: 3, parked: 0 });
      const [bill] = await docsOf([`LAX-SHOP-BILL-${refunded.payoutId}`]);
      expect(bill?.grossPence).toBe(25_500);
    });

    it("tells finance, once, of money returned after a payout was booked; Books is left alone", async () => {
      await aim("bid", "dry_run");
      const seed = await seedBidPayout(owner);
      const recorder = new UnappliedMoneyRecorder(
        new DrizzleUnappliedMoneyReader(worker),
        new WorkerDomainEventSink(
          new WorkerDomainEventPublisher({ publishValidateMode: "enforce" }),
          worker,
        ),
      );
      const withTasks = new AccountingProjection({
        facts: {} as never,
        payoutFacts,
        settings: repos.settingReader,
        registry: repos.registry,
        books: {
          lookup: repos.lookup,
          creditNotes: repos.creditNotes,
          transitions: repos.transitions,
        },
        routes: {
          ...ACCOUNTING_EVENT_ROUTES,
          ...payoutEventRoutes({ bid: ANSWERED, shop: ANSWERED }),
        },
        tasks: payoutReturnTaskOpener(recorder, new DrizzleTransactionRunner(worker)),
      });
      const transferId = `tr_${randomUUID().replace(/-/g, "")}`;
      // A task is keyed by its event's id, which a reused database must not have seen before.
      const newEvent = (eventType: string, payload: unknown) => ({
        ...event(eventType, seed.payoutId, payload),
        id: randomInt(10_000_000, 2_000_000_000),
      });
      const reversal = newEvent("payout.disbursement_reversed", {
        legalEntityId: seed.sellerId,
        stripeTransferId: transferId,
        amountMinor: 2_500,
      });
      const open = async () =>
        (await new DrizzleAdminWorkItemsReader(owner).listUnappliedMoney(500)).filter((item) =>
          item.href.endsWith(seed.payoutId),
        );

      // Nothing is booked yet: nothing to tell.
      expect(await withTasks.project(reversal)).not.toHaveProperty("tasks");

      await withTasks.project(await billDue(seed));
      await markBidPaid(owner, seed.payoutId);
      await withTasks.project(event("payout.paid", seed.payoutId));
      await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
      const before = await docsOf(bidRefs(seed));
      expect(before.map((d) => d.state)).toEqual(["issued", "issued", "issued"]);

      expect(await withTasks.project(reversal)).toMatchObject({ created: 0, tasks: 1 });
      await withTasks.project(reversal);
      const items = await open();
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        title: "Transfer taken back after Books payment",
        subtitle: expect.stringContaining("£25.00"),
        href: `/admin/payouts?payout=${seed.payoutId}`,
      });
      expect(items[0]?.hint).toContain("Seller: ");
      expect(items[0]?.hint).toContain(transferId);
      expect(items[0]?.hint).toContain(`LAX-BID-BPAY-${seed.payoutId}`);

      // Money the seller paid back names no payout: their booked payment holds it all the same.
      expect(
        await withTasks.project(
          newEvent("payout.recovery_recorded", {
            legalEntityId: seed.sellerId,
            via: "money_received",
            amountMinor: 900,
          }),
        ),
      ).toMatchObject({ tasks: 1 });
      expect(await open()).toHaveLength(2);
      expect(await docsOf(bidRefs(seed))).toEqual(before);
    });

    it("reconciles the day's payouts against their bills and payments to the penny", async () => {
      await aim("bid", "dry_run");
      const store = new DrizzleStripeReconciliationStore(worker);
      const target = { provider: "books", mode: "dry_run" } as const;
      const seed = await seedBidPayout(owner);
      const day = seed.createdAt.toISOString().slice(0, 10);
      // An open payout has no bill yet, so nothing is expected of the books for it.
      const open = await store.payoutTotals("london_auction_xchange", day, target);
      expect(open.find((t) => t.kind === "bill")).toMatchObject({ laxCount: 0, unmatchedCount: 0 });
      // Once it stops taking lines and before anything is projected, its bill is missing.
      const due = await billDue(seed);
      const before = await store.payoutTotals("london_auction_xchange", day, target);
      expect(before.find((t) => t.kind === "bill")).toMatchObject({
        laxPence: NET,
        laxCount: 1,
        unmatchedCount: 1,
      });
      await projection(true).project(due);
      await drain("dry_run", createZohoBooksDryRunAdapter({ orgs: testOrgConfigs() }), {});
      const after = await store.payoutTotals("london_auction_xchange", day, target);
      expect(after.find((t) => t.kind === "bill")).toMatchObject({
        laxPence: NET,
        laxCount: 1,
        booksPence: NET,
        booksCount: 1,
        unmatchedCount: 0,
      });
      // A ledger that changed after the bill: the bill no longer matches the payout.
      await owner.execute(sql`update payout set gross_amount = gross_amount - 1, net_amount = net_amount - 1
        where id = ${seed.payoutId}`);
      const changed = await store.payoutTotals("london_auction_xchange", day, target);
      expect(changed.find((t) => t.kind === "bill")).toMatchObject({
        laxPence: NET - 100,
        booksPence: NET,
        unmatchedCount: 1,
      });
      const [doc] = await owner
        .select({ id: accountingDocument.id })
        .from(accountingDocument)
        .where(
          and(
            eq(accountingDocument.laxReference, `LAX-BID-BILL-${seed.payoutId}`),
            eq(accountingDocument.targetMode, "dry_run"),
          ),
        );
      expect(doc).toBeDefined();
    });
  },
);
