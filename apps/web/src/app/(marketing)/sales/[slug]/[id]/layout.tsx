import { requireSalePage } from "@/lib/marketing/sale-page-existence";
import { requireRecordId } from "@/lib/routing/record-id";
import type { ReactNode } from "react";

/** Answers 404 for a sale that does not exist before the loading shell below streams. */
export default async function SaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  requireRecordId(id);
  await requireSalePage(id);
  return children;
}
