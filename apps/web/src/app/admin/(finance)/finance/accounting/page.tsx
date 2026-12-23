import { AccountingQueueList } from "@/components/admin/finance/accounting-queue-list";
import { BooksConnectionCard } from "@/components/admin/finance/books-connection-card";
import {
  ACCOUNTING_DESCRIPTION,
  type AccountingSearch,
} from "@/lib/admin/finance/accounting-queue.vm";
import { loadAdminAccountingPage } from "@/lib/admin/finance/load-accounting-page";
import { loadAccountingBooksCardModel } from "@/lib/admin/finance/load-books-connection";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { BOOKS_CONNECTION_MANAGE_ACCESS } from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { type UserRole, userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate("Accounting", ACCOUNTING_DESCRIPTION);

export default async function AdminAccountingPage({
  searchParams,
}: {
  searchParams: Promise<AccountingSearch>;
}) {
  const sp = await searchParams;
  const page = await loadAdminAccountingPage(sp);
  const user = await getServerSessionUser();
  const mayManageBooks =
    user !== null &&
    userHasAccessTo(user.role as UserRole, user.staffRoles, BOOKS_CONNECTION_MANAGE_ACCESS);
  const booksModel = await loadAccountingBooksCardModel(mayManageBooks);
  return (
    <AccountingQueueList
      search={page.search}
      tab={page.tab}
      rows={page.rows}
      counts={page.counts}
      issuedToday={page.issuedToday}
      lastSent={page.lastSent}
      reference={page.reference}
      referenceError={page.referenceError}
      pageSize={page.pageSize}
      pagination={page.pagination}
      filtered={page.filtered}
      loadError={page.loadError}
      canAct={page.canAct}
      rehearsal={page.rehearsal}
      unreadable={page.unreadable}
      partFunded={page.partFunded}
      unattributed={page.unattributed}
      booksConnection={<BooksConnectionCard model={booksModel} />}
    />
  );
}
