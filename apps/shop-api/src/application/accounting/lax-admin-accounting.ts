import { LEGAL_ENTITY_NAMES } from "@auction/accounting-domain";
import type { Database } from "@auction/db";
import { zohoBooksConnection } from "@auction/db/schema";
import {
  AccountingQueueService,
  type IAccountingAuditTrail,
  type IAccountingQueueService,
  type ILegalEntityAccessPolicy,
  type StaffSurface,
  SurfaceLegalEntityAccessPolicy,
} from "@auction/finance-runtime";
import type {
  FactsRead,
  IBidAccountingFactsReader,
  IPartFundedTransfersReader,
  IUnattributedRefundsReader,
} from "@auction/persistence/interfaces";
import {
  DrizzleShopDeliveryReader,
  createAccountingRepositories,
} from "@auction/persistence/repositories";
import type { AdminAccountingBooksStatus } from "@auction/shop-contracts";
import { eq } from "drizzle-orm";
import type { ShopUnitOfWork } from "../ports/shop-unit-of-work.js";

/** The company this API's staff app may see: the surface is fixed here, never by a request. */
export const LAX_ADMIN_SCOPE: { access: ILegalEntityAccessPolicy; surface: StaffSurface } = {
  access: new SurfaceLegalEntityAccessPolicy(),
  surface: "lax_admin",
};

/** The Books company LAX Admin shows: London Art Exchange Ltd. */
export const LAX_ADMIN_LEGAL_ENTITY = "london_art_exchange" as const;

export const ACCOUNTING_DOCUMENT_TARGET = "accounting_document";
export const ACCOUNTING_CAPABILITY = "accounting.write";

/** Records who tried a document again or released it, in the LAX Admin audit log. */
export function createAccountingAuditTrail(
  uow: Pick<ShopUnitOfWork, "run">,
): IAccountingAuditTrail {
  const record =
    (action: string) =>
    async (input: {
      documentId: string;
      actorUserId: string;
      payload: Record<string, unknown>;
    }) => {
      await uow.run((tx) =>
        tx.audit.append({
          actorSubjectId: input.actorUserId,
          capability: ACCOUNTING_CAPABILITY,
          action,
          targetType: ACCOUNTING_DOCUMENT_TARGET,
          targetId: input.documentId,
          afterJson: input.payload,
        }),
      );
    };
  return {
    retryRequested: record("accounting_document.retry_requested"),
    releaseRequested: record("accounting_document.release_requested"),
  };
}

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
  db: Database;
  uow: Pick<ShopUnitOfWork, "run">;
  now?: () => Date;
}): IAccountingQueueService {
  const repos = createAccountingRepositories(input.db, { now: input.now ?? (() => new Date()) });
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
    shopDelivery: new DrizzleShopDeliveryReader(input.db),
  });
}

export type AccountingBooksStatusReader = { read(): Promise<AdminAccountingBooksStatus> };

type ConnectionRow = {
  connectionStatus: "healthy" | "needs_reauth";
  connectedAt: Date | null;
  lastRefreshedAt: Date | null;
  lastRefreshErrorCode: string | null;
};

/** How the company's connection rows read as one card; pure, so it is tested without a database. */
export function booksStatusOf(rows: readonly ConnectionRow[]): AdminAccountingBooksStatus {
  const legalName = LEGAL_ENTITY_NAMES[LAX_ADMIN_LEGAL_ENTITY];
  const [row] = rows;
  if (!row) {
    return {
      legalName,
      state: "not_connected",
      connectedAt: null,
      lastRefreshedAt: null,
      problemCode: null,
    };
  }
  const shared = {
    legalName,
    connectedAt: row.connectedAt?.toISOString() ?? null,
    lastRefreshedAt: row.lastRefreshedAt?.toISOString() ?? null,
  };
  // Two Books organisations for one company is the same "needs attention" the Bid status flags.
  if (rows.length > 1) {
    return { ...shared, state: "needs_reconnecting", problemCode: "duplicate_connection" };
  }
  if (row.connectionStatus === "healthy") {
    return { ...shared, state: "connected", problemCode: null };
  }
  return {
    ...shared,
    state: "needs_reconnecting",
    problemCode: row.lastRefreshErrorCode ?? "needs_reauth",
  };
}

/**
 * The company's Books connection, read only. It selects the non-secret columns shop_app is granted
 * and no others: never a sealed token, never who connected it.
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
        .where(eq(zohoBooksConnection.legalEntity, LAX_ADMIN_LEGAL_ENTITY));
      return booksStatusOf(rows);
    },
  };
}
