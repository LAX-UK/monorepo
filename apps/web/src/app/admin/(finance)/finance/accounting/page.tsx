import { AccountingQueueList } from "@/components/admin/finance/accounting-queue-list";
import { BooksConnectionCard } from "@/components/admin/finance/books-connection-card";
import {
  connectBooksAction,
  disconnectBooksAction,
} from "@/lib/actions/admin/admin-books-connection";
import {
  ACCOUNTING_DESCRIPTION,
  type AccountingSearch,
} from "@/lib/admin/finance/accounting-queue.vm";
import { booksCallbackNotice } from "@/lib/admin/finance/books-callback-error";
import { loadAdminAccountingPage } from "@/lib/admin/finance/load-accounting-page";
import { loadBooksCardModel } from "@/lib/admin/finance/load-books-connection";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { Notice } from "@auction/staff-ui";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate("Accounting", ACCOUNTING_DESCRIPTION);

export default async function AdminAccountingPage({
  searchParams,
}: {
  searchParams: Promise<AccountingSearch>;
}) {
  const sp = await searchParams;
  const page = await loadAdminAccountingPage(sp);
  const booksModel = await loadBooksCardModel(page.canAct);
  const notice = booksCallbackNotice(typeof sp.books === "string" ? sp.books : undefined);
  return (
    <AccountingQueueList
      search={page.search}
      tab={page.tab}
      rows={page.rows}
      counts={page.counts}
      issuedToday={page.issuedToday}
      lastSent={page.lastSent}
      organisation={page.organisation}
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
      booksConnection={
        <>
          {notice ? (
            <Notice tone={notice.tone === "success" ? "success" : "danger"} title={notice.text} />
          ) : null}
          <BooksConnectionCard
            model={booksModel}
            connectAction={connectBooksAction}
            disconnectAction={disconnectBooksAction}
          />
        </>
      }
    />
  );
}
