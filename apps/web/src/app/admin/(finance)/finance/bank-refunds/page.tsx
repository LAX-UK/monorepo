import { BankRefundsList } from "@/components/admin/finance/bank-refunds-list";
import {
  BANK_REFUNDS_DESCRIPTION,
  type BankRefundsSearch,
} from "@/lib/admin/finance/bank-refunds.vm";
import { loadAdminBankRefundsPage } from "@/lib/admin/finance/load-bank-refunds-page";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate("Bank refunds", BANK_REFUNDS_DESCRIPTION);

export default async function AdminBankRefundsPage({
  searchParams,
}: {
  searchParams: Promise<BankRefundsSearch>;
}) {
  const page = await loadAdminBankRefundsPage(await searchParams);
  return (
    <BankRefundsList
      search={page.search}
      status={page.status}
      refunds={page.refunds}
      canAct={page.canAct}
      loadError={page.loadError}
    />
  );
}
