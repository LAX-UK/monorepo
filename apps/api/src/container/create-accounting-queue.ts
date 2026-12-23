import type { Database } from "@auction/db";
import {
  AccountingQueueService,
  type IAccountingQueueService,
  type ILegalEntityAccessPolicy,
  type StaffSurface,
  SurfaceLegalEntityAccessPolicy,
  createBooksDocumentLinks,
} from "@auction/finance-runtime";
import type { IAccountingDocumentBrowser } from "@auction/persistence/interfaces";
import {
  DrizzleBidAccountingFactsReader,
  DrizzleShopDeliveryReader,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { DomainEventAccountingAuditTrail } from "../services/admin/accounting/accounting-audit-trail.js";
import type { IDomainEventSink } from "../services/domain-event-sink.js";

/** Which company this API's staff app may see: the surface is fixed here, never by a request. */
export type AccountingScope = {
  access: ILegalEntityAccessPolicy;
  surface: StaffSurface;
};

/** This API serves Bid admin, so it sees London Auction Xchange's books only. */
const BID_ADMIN_SCOPE: AccountingScope = {
  access: new SurfaceLegalEntityAccessPolicy(),
  surface: "bid_admin",
};

export type ContainerAccountingQueue = {
  /** The scope every accounting read and action is held to. */
  scope: AccountingScope;
  accountingQueue: IAccountingQueueService;
  /** The same reader, for the Books source on the Failed jobs page (which applies `scope`). */
  accountingBrowser: IAccountingDocumentBrowser;
};

/**
 * Finance › Accounting for Bid admin: reads the accounting documents of London Auction Xchange, requeues one when staff try it again and
 * releases a parked one once its reason is settled (rebuilt from the stored Bid rows, or a Shop
 * order's stored delivery). Nothing here
 * sends to Books; the worker's sender does, in the mode each document was made for.
 */
export function createAccountingQueue(input: {
  db: Database;
  domainEventSink: IDomainEventSink;
  env: Pick<Env, "APP_ENV" | "ZOHO_BOOKS_ORG_CONFIG">;
}): ContainerAccountingQueue {
  const repos = createAccountingRepositories(input.db, { now: () => new Date() });
  return {
    scope: BID_ADMIN_SCOPE,
    accountingQueue: new AccountingQueueService({
      ...BID_ADMIN_SCOPE,
      browser: repos.browser,
      partFunded: repos.partFunded,
      transitions: repos.transitions,
      audit: new DomainEventAccountingAuditTrail(input.domainEventSink),
      booksLink: createBooksDocumentLinks(input.env),
      facts: new DrizzleBidAccountingFactsReader(input.db),
      lookup: repos.lookup,
      releaseBasis: repos.releaseBasis,
      shopDelivery: new DrizzleShopDeliveryReader(input.db),
      unattributedRefunds: repos.unattributedRefunds,
      creditNotes: repos.creditNotes,
    }),
    accountingBrowser: repos.browser,
  };
}
