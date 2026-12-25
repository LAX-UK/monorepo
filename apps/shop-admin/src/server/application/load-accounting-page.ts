import type { AdminAccountingBooksStatus } from "@auction/shop-contracts/admin-accounting";
import type { AccountingSearch } from "@auction/staff-ui/finance";
import type { AccountingQueuePage } from "@auction/types";
import {
  type AccountingPageModel,
  accountingApiPath,
  accountingRequest,
  toAccountingPageModel,
} from "../domain/accounting.vm";
import { type AdminFetchResult, fetchAdminJson } from "./load-admin-data";

export type AccountingPageLoad =
  | { status: "unauthorized" }
  | { status: "forbidden" }
  | {
      status: "ok";
      model: AccountingPageModel;
      books: AdminAccountingBooksStatus | null;
    };

/**
 * The list and the Books connection, read together. A refusal of the list decides the page
 * (sign in, or no access); anything else leaves the page up with a notice where the data would be.
 */
export async function loadAccountingPage(search: AccountingSearch): Promise<AccountingPageLoad> {
  const request = accountingRequest(search);
  const list: Promise<AdminFetchResult<AccountingQueuePage> | null> = request.referenceError
    ? Promise.resolve(null)
    : fetchAdminJson<AccountingQueuePage>(
        accountingApiPath({
          tab: request.tab,
          reference: request.typedReference || null,
          limit: request.limit,
          offset: request.offset,
        }),
      );
  const [listResult, booksResult] = await Promise.all([
    list,
    fetchAdminJson<AdminAccountingBooksStatus>("finance/accounting/books/status"),
  ]);
  for (const result of [listResult, booksResult]) {
    if (result?.status === "unauthorized") return { status: "unauthorized" };
    if (result?.status === "forbidden" || result?.status === "not_found") {
      return { status: "forbidden" };
    }
  }
  return {
    status: "ok",
    model: toAccountingPageModel(request, listResult?.status === "ok" ? listResult.data : null),
    books: booksResult.status === "ok" ? booksResult.data : null,
  };
}
