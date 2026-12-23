import { AccountingQueueScreen } from "@/components/accounting/accounting-queue-screen.client";
import { BooksConnectionCard } from "@/components/accounting/books-connection-card.client";
import { AdminFailedPage } from "@/components/admin-fetch-state";
import { loadAccountingPage } from "@/server/application/load-accounting-page";
import { toBooksCardModel } from "@/server/domain/books-connection-card.vm";
import { ACCOUNTING_DESCRIPTION, type AccountingSearch } from "@auction/staff-ui/finance";
import { redirect } from "next/navigation";

export const metadata = { title: "Accounting", description: ACCOUNTING_DESCRIPTION };

export default async function AccountingPage({
  searchParams,
}: {
  searchParams: Promise<AccountingSearch>;
}) {
  const loaded = await loadAccountingPage(await searchParams);
  if (loaded.status === "unauthorized") redirect("/login");
  if (loaded.status === "forbidden")
    return <AdminFailedPage title="Accounting" status="forbidden" />;
  const { model, books } = loaded;
  return (
    <AccountingQueueScreen
      search={model.search}
      tab={model.tab}
      rows={model.rows}
      counts={model.counts}
      issuedToday={model.issuedToday}
      lastSent={model.lastSent}
      reference={model.reference}
      referenceError={model.referenceError}
      pageSize={model.pageSize}
      pagination={model.pagination}
      filtered={model.filtered}
      loadError={model.loadError}
      canAct={model.canAct}
      rehearsal={model.rehearsal}
      unreadable={model.unreadable}
      partFunded={model.partFunded}
      unattributed={model.unattributed}
      booksConnection={<BooksConnectionCard model={toBooksCardModel(books)} />}
    />
  );
}
