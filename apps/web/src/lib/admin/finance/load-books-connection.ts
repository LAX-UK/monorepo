import "server-only";

import {
  BID_ADMIN_BOOKS_SCOPE,
  BOOKS_INTEGRATION_PATH,
  BOOKS_MANAGEMENT_SCOPE,
  type BooksCardModel,
  toBooksCardModel,
} from "@/lib/admin/finance/books-connection.vm";
import {
  getBooksConnectionStatus,
  getBooksManagementStatus,
} from "@/lib/data/http/admin-books-connection.server";

/**
 * The Accounting page's card: London Auction Xchange's connection, status only, with a link to
 * where connections are managed when the person may open it. A failure becomes a model, so the
 * queue under it never breaks.
 */
export async function loadAccountingBooksCardModel(canManage: boolean): Promise<BooksCardModel> {
  const common = {
    scope: BID_ADMIN_BOOKS_SCOPE,
    manage: canManage,
    managedAt: BOOKS_INTEGRATION_PATH,
  };
  try {
    const status = await getBooksConnectionStatus();
    return toBooksCardModel({ status, forbidden: false, ...common });
  } catch (error) {
    const forbidden = error instanceof Error && error.message === "forbidden";
    return toBooksCardModel({ status: null, forbidden, ...common });
  }
}

/** The Integrations page's card: both companies and the orphans, with connect and disconnect. */
export async function loadBooksManagementCardModel(): Promise<BooksCardModel> {
  const common = { scope: BOOKS_MANAGEMENT_SCOPE, manage: true };
  try {
    const status = await getBooksManagementStatus();
    return toBooksCardModel({ status, forbidden: false, ...common });
  } catch (error) {
    const forbidden = error instanceof Error && error.message === "forbidden";
    return toBooksCardModel({ status: null, forbidden, ...common });
  }
}
