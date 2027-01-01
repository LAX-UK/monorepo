import { randomUUID } from "node:crypto";
import type { TargetMode } from "@auction/accounting-domain";
import { booksOrganisationsFor } from "@auction/accounting-zoho-books";
import type { createDb } from "@auction/db";
import type { IEmailService } from "@auction/email";
import {
  DrizzleZohoTokenStore,
  StripeClientFactory,
  UnappliedMoneyRecorder,
  createBooksAccountingAdapters,
} from "@auction/finance-runtime";
import {
  DrizzleBidAccountingFactsReader,
  DrizzlePayoutAccountingFactsReader,
  DrizzleShopAccountingFactsReader,
  DrizzleTransactionRunner,
  DrizzleUnappliedMoneyReader,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import { createAccountingAlertSink } from "../finance/accounting/accounting-alerts.js";
import { ACCOUNTING_CRON_MONITORS } from "../finance/accounting/accounting-alerts.js";
import { AccountingCreditNoteRefund } from "../finance/accounting/accounting-credit-note-refund.service.js";
import { AccountingDirectBankRefund } from "../finance/accounting/accounting-direct-bank-refund.service.js";
import { AccountingInvoiceCopy } from "../finance/accounting/accounting-invoice-copy.service.js";
import { AccountingPayoutBillReconcile } from "../finance/accounting/accounting-payout-bill-reconcile.service.js";
import { AccountingProjection } from "../finance/accounting/accounting-projection.service.js";
import { AccountingRemainder } from "../finance/accounting/accounting-remainder.service.js";
import type { AccountingRuntime } from "../finance/accounting/accounting-runtime.js";
import { AccountingSender } from "../finance/accounting/accounting-sender.service.js";
import { AccountingStatusCheck } from "../finance/accounting/accounting-status-check.service.js";
import { AccountingWatch } from "../finance/accounting/accounting-watch.service.js";
import { payoutReturnTaskOpener } from "../finance/accounting/payout-return-task.js";
import { shopStorefrontBase } from "../finance/accounting/shop-invoice-email.js";
import {
  type StripeBalanceReader,
  type StripeReadClient,
  StripeSdkBalanceReader,
} from "../finance/accounting/stripe-balance-reader.js";
import { StripeBooksSync } from "../finance/accounting/stripe-books-sync.service.js";
import { StripeReconciliation } from "../finance/accounting/stripe-reconciliation.service.js";
import type { IWorkerDomainEventSink } from "../interfaces/worker-domain-event-sink.js";
import { throttledCronMonitor } from "../lib/sentry-cron.js";
import { DrizzleProjectorCursorStart } from "../repositories/drizzle-projector-cursor-start.js";

/** The sender runs every couple of seconds; its cron monitor hears from it every 5 minutes. */
const SENDER_CHECK_IN_EVERY_MS = 5 * 60_000;

/**
 * Builds the accounting projector and sender for Books. Without Books organisation settings
 * nothing is built, so neither runs and nothing new touches the database. With them, both still
 * do nothing until the accounting switch aims a product at Books. The adapters come from
 * `createBooksAccountingAdapters`: the dry run, plus the real HTTP adapter for `test_org` and
 * `live` where organisations are bound to that mode in code (none yet, so none are built).
 */
export function createAccountingRuntime(deps: {
  env: Pick<
    WorkerEnv,
    | "APP_ENV"
    | "ZOHO_BOOKS_ORG_CONFIG"
    | "ZOHO_BOOKS_CLIENT_ID"
    | "ZOHO_BOOKS_CLIENT_SECRET"
    | "ZOHO_BOOKS_TOKEN_DEK_KEY"
    | "ZOHO_BOOKS_API_BASE_URL"
    | "ZOHO_BOOKS_ACCOUNTS_BASE_URL"
    | "WEB_ORIGIN"
    | "SHOP_STOREFRONT_URL"
    | "STRIPE_BOOKS_READ_KEYS"
  >;
  db: ReturnType<typeof createDb>;
  /** Shared with every replica: Books' daily call budget, rate window and token refresh lock. */
  redis: Redis;
  log: Logger;
  sentryMonitorSlugs?: Record<string, string>;
  /** Document storage, where LAX keeps its copy of each issued invoice's PDF. */
  storage: { putObject(key: string, body: Buffer, contentType: string): Promise<unknown> };
  /** The email outbox; only an invoice Books issued for real is ever emailed. */
  email: Pick<IEmailService, "enqueue">;
  /** Where the status check's finance tasks are written (domain events, with their alert). */
  domainEventSink: IWorkerDomainEventSink;
}): AccountingRuntime | undefined {
  const adapters = createBooksAccountingAdapters(
    deps.env,
    booksOrganisationsFor(deps.env.APP_ENV),
    {
      redis: deps.redis,
      tokenStore: new DrizzleZohoTokenStore(deps.db),
      logger: {
        log: (level, event, fields) => deps.log[level]({ ...fields, event }, event),
      },
    },
  );
  if (!adapters) return undefined;
  const repos = createAccountingRepositories(deps.db, { now: () => new Date() });
  // One sink for every accounting alert: logged, and sent to Sentry where the alert rules page.
  const alerts = createAccountingAlertSink(deps.log);
  deps.log.info({ modes: Object.keys(adapters.byMode) }, "accounting_runtime_built");
  const shopFacts = new DrizzleShopAccountingFactsReader(deps.db);
  const payoutFacts = new DrizzlePayoutAccountingFactsReader(deps.db);
  try {
    shopStorefrontBase(deps.env.SHOP_STOREFRONT_URL);
  } catch (error) {
    // Said at start-up too: the Shop may not be live yet, but its emails will wait until this is set.
    deps.log.warn(
      { reason: error instanceof Error ? error.message : "unknown" },
      "accounting_shop_storefront_url_unusable",
    );
  }
  // A payment recorded in Books by hand, or payout money returned after Books recorded it paid,
  // becomes a finance task; nothing here can apply money.
  const financeTasks = new UnappliedMoneyRecorder(
    new DrizzleUnappliedMoneyReader(deps.db),
    deps.domainEventSink,
  );
  const statusCheck = new AccountingStatusCheck({
    store: repos.booksStatus,
    statusesByMode: Object.fromEntries(
      Object.entries(adapters.byMode).map(([mode, ports]) => [mode, ports.statuses]),
    ),
    organisationIds: adapters.organisationIds,
    tasks: { open: (tx, money) => financeTasks.record(tx, money, null) },
    alerts,
    transactions: new DrizzleTransactionRunner(deps.db),
    log: deps.log,
    now: () => new Date(),
  });
  const stripeReaders = stripeBooksReaders(deps.env.STRIPE_BOOKS_READ_KEYS);
  return {
    statusCheck,
    stripeSync: new StripeBooksSync({
      ledger: repos.stripeLedger,
      settings: repos.settingReader,
      readers: stripeReaders,
      now: () => new Date(),
      log: deps.log,
    }),
    reconciliation: new StripeReconciliation({
      store: repos.reconciliation,
      settings: repos.settingReader,
      readers: stripeReaders,
      storage: deps.storage,
      alerts,
      now: () => new Date(),
      log: deps.log,
    }),
    payoutBills: new AccountingPayoutBillReconcile({
      payouts: payoutFacts,
      events: deps.domainEventSink,
      now: () => new Date(),
      log: deps.log,
    }),
    projection: new AccountingProjection({
      facts: new DrizzleBidAccountingFactsReader(deps.db),
      shopFacts,
      payoutFacts,
      settings: repos.settingReader,
      registry: repos.registry,
      books: {
        lookup: repos.lookup,
        creditNotes: repos.creditNotes,
        transitions: repos.transitions,
      },
      alerts,
      tasks: payoutReturnTaskOpener(financeTasks, new DrizzleTransactionRunner(deps.db)),
    }),
    sender: new AccountingSender({
      workQueue: repos.workQueue,
      dueWork: repos.dueWork,
      transitions: repos.transitions,
      settings: repos.settingReader,
      portsByMode: adapters.byMode,
      destinations: adapters.destinations,
      transientErrorPrefixes: adapters.transientErrorPrefixes,
      newLeaseToken: randomUUID,
      log: deps.log,
    }),
    invoiceCopy: new AccountingInvoiceCopy({
      copies: repos.copies,
      settings: repos.settingReader,
      pdfsByMode: Object.fromEntries(
        Object.entries(adapters.byMode).map(([mode, ports]) => [mode, ports.pdfs]),
      ),
      storage: deps.storage,
      emailFacts: repos.invoiceEmailFacts,
      shopEmailFacts: shopFacts,
      email: deps.email,
      webBaseUrl: deps.env.WEB_ORIGIN,
      shopStorefrontUrl: deps.env.SHOP_STOREFRONT_URL,
      now: () => new Date(),
      log: deps.log,
      alerts,
    }),
    remainder: new AccountingRemainder({
      remainders: repos.remainders,
      settings: repos.settingReader,
      portsByMode: Object.fromEntries(
        Object.entries(adapters.byMode).map(([mode, ports]) => [mode, ports.remainders]),
      ),
      log: deps.log,
    }),
    creditNoteRefund: new AccountingCreditNoteRefund({
      refunds: repos.creditNoteRefunds,
      settings: repos.settingReader,
      portsByMode: Object.fromEntries(
        Object.entries(adapters.byMode).map(([mode, ports]) => [mode, ports.creditNoteRefunds]),
      ),
      log: deps.log,
      alerts,
    }),
    directBankRefund: new AccountingDirectBankRefund({
      refunds: repos.directBankRefunds,
      settings: repos.settingReader,
      portsByMode: Object.fromEntries(
        Object.entries(adapters.byMode).map(([mode, ports]) => [mode, ports.creditNoteRefunds]),
      ),
      log: deps.log,
      alerts,
    }),
    cursorStart: new DrizzleProjectorCursorStart(deps.db),
    watch: new AccountingWatch({
      attention: repos.attention,
      settings: repos.settingReader,
      senderModes: Object.keys(adapters.byMode) as TargetMode[],
      alerts,
      now: () => new Date(),
      statusRuns: {
        lastFinishedRunAt: () => repos.booksStatus.lastFinishedRunAt(),
        firstStartedRunAt: () => repos.booksStatus.firstStartedRunAt(),
        expectedSince: new Date(),
      },
    }),
    senderCheckIn: throttledCronMonitor(
      ACCOUNTING_CRON_MONITORS.sender,
      deps.sentryMonitorSlugs ?? {},
      SENDER_CHECK_IN_EVERY_MS,
    ),
  };
}

/**
 * One read-only reader per restricted key. The keys can only read (Balance, Balance transaction
 * sources, Payouts), and the readers only list and retrieve: nothing writes to Stripe.
 */
function stripeBooksReaders(keys: string | undefined): StripeBalanceReader[] {
  if (!keys) return [];
  return keys.split(",").flatMap((key) => {
    const client = new StripeClientFactory(key).get();
    return client ? [new StripeSdkBalanceReader(client as unknown as StripeReadClient)] : [];
  });
}
