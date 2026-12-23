import type { Database } from "@auction/db";
import { zohoBooksConnection } from "@auction/db/schema";
import {
  type AccountingQueueDeps,
  AccountingQueueService,
  type IAccountingQueueService,
  type ILegalEntityAccessPolicy,
  type StaffSurface,
  SurfaceLegalEntityAccessPolicy,
} from "@auction/finance-runtime";
import type {
  FactsRead,
  IAccountingDocumentBrowser,
  IAccountingDocumentLookup,
  IAccountingDocumentTransitions,
  IAccountingReleaseBasisReader,
  IBidAccountingFactsReader,
  IPartFundedTransfersReader,
  IUnattributedRefundsReader,
} from "@auction/persistence/interfaces";
import { desc, eq } from "drizzle-orm";
import {
  type AccountingBooksStatusReader,
  LAX_ADMIN_LEGAL_ENTITY,
  booksStatusOf,
  createAccountingAuditTrail,
} from "../../application/accounting/lax-admin-accounting.js";
import type { ShopUnitOfWork } from "../../application/ports/shop-unit-of-work.js";

/** The company this API's staff app may see: the surface is fixed here, never by a request. */
export const LAX_ADMIN_SCOPE: { access: ILegalEntityAccessPolicy; surface: StaffSurface } = {
  access: new SurfaceLegalEntityAccessPolicy(),
  surface: "lax_admin",
};

const NO_BID_FACTS = { status: "skip", reason: "not_a_lax_admin_document" } as const;
const noFacts = async (): Promise<FactsRead<never>> => NO_BID_FACTS;

/**
 * Bid's stored rows are not LAX Admin's to read (shop_app has no access to them) and a London Art
 * Exchange document is never a Bid one, so every read answers that there is nothing to rebuild.
 */
export const NO_BID_ACCOUNTING_FACTS: IBidAccountingFactsReader = {
  invoiceRaised: noFacts,
  paymentCaptured: noFacts,
  paymentRefunded: noFacts,
  deliveryRefunded: noFacts,
  defaultedInvoice: noFacts,
  voidedInvoice: noFacts,
  paymentGroupSettled: noFacts,
  deliveryGroupOf: async () => null,
};

const NONE: IPartFundedTransfersReader & IUnattributedRefundsReader = {
  list: async () => [],
};

/**
 * Finance › Accounting for LAX Admin: the shared queue service on the `lax_admin` surface, which
 * sees London Art Exchange Ltd's documents only (a document of the other company is a 404).
 * Bank transfers and "Pay several" refunds belong to Bid, so those readers are empty here.
 */
export function createLaxAdminAccountingQueue(input: {
  /** The accounting repositories, built by the container. */
  repos: {
    browser: IAccountingDocumentBrowser;
    transitions: IAccountingDocumentTransitions;
    lookup: IAccountingDocumentLookup;
    releaseBasis: IAccountingReleaseBasisReader;
  };
  uow: Pick<ShopUnitOfWork, "run">;
  /** A paid Shop order's stored delivery, a parked outside-UK delivery invoice is rebuilt from. */
  shopDelivery: NonNullable<AccountingQueueDeps["shopDelivery"]>;
}): IAccountingQueueService {
  const { repos } = input;
  return new AccountingQueueService({
    ...LAX_ADMIN_SCOPE,
    browser: repos.browser,
    partFunded: NONE,
    unattributedRefunds: NONE,
    transitions: repos.transitions,
    audit: createAccountingAuditTrail(input.uow),
    booksLink: () => null,
    facts: NO_BID_ACCOUNTING_FACTS,
    lookup: repos.lookup,
    releaseBasis: repos.releaseBasis,
    shopDelivery: input.shopDelivery,
  });
}

/**
 * The company's Books connection, read only. It selects the non-secret columns shop_app is granted
 * and no others: never a sealed token, never who connected it. Rows come newest connection first, so
 * with a duplicate connection the dates shown are the same on every load. The tie-break uses only
 * granted columns (shop_app cannot read `id`, and ordering by a column needs its SELECT).
 */
export function createBooksStatusReader(db: Database): AccountingBooksStatusReader {
  return {
    async read() {
      const rows = await db
        .select({
          connectionStatus: zohoBooksConnection.connectionStatus,
          connectedAt: zohoBooksConnection.connectedAt,
          lastRefreshedAt: zohoBooksConnection.lastRefreshedAt,
          lastRefreshErrorCode: zohoBooksConnection.lastRefreshErrorCode,
        })
        .from(zohoBooksConnection)
        .where(eq(zohoBooksConnection.legalEntity, LAX_ADMIN_LEGAL_ENTITY))
        .orderBy(
          desc(zohoBooksConnection.connectedAt),
          desc(zohoBooksConnection.lastRefreshedAt),
          desc(zohoBooksConnection.connectionStatus),
          desc(zohoBooksConnection.lastRefreshErrorCode),
        );
      return booksStatusOf(rows);
    },
  };
}
