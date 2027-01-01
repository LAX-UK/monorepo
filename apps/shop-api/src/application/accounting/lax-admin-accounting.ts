import { LEGAL_ENTITY_NAMES } from "@auction/accounting-domain";
import type { IAccountingAuditTrail } from "@auction/finance-runtime";
import type { AdminAccountingBooksStatus } from "@auction/shop-contracts/admin-accounting";
import type { ShopUnitOfWork } from "../ports/shop-unit-of-work.js";

/** The Books company LAX Admin shows: London Art Exchange Ltd. */
export const LAX_ADMIN_LEGAL_ENTITY = "london_art_exchange" as const;

export const ACCOUNTING_DOCUMENT_TARGET = "accounting_document";
export const ACCOUNTING_CAPABILITY = "accounting.write";

/** Records who tried a document again, booked it on today's date or released it, in the LAX Admin audit log. */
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
    bookTodayRequested: record("accounting_document.book_today_requested"),
  };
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
