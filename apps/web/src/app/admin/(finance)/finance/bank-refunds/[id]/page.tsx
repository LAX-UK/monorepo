import { BankRefundRecord } from "@/components/admin/finance/bank-refund-record";
import { getBankRefund } from "@/lib/data/http/admin-bank-refunds.server";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = metadataForPrivate(
  "Bank refund",
  "One bank refund: who asked, who approved, and where it was recorded.",
);

export default async function AdminBankRefundPage({ params }: Props) {
  const { id } = await params;
  const refund = await getBankRefund(id);
  if (!refund) notFound();
  return <BankRefundRecord refund={refund} />;
}
