import { requireLotPage } from "@/lib/marketing/lot-page-existence";
import type { ReactNode } from "react";

/**
 * Answers 404 for a lot that does not exist, and a permanent redirect for a wrong slug, before the
 * loading shell below streams.
 */
export default async function LotLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  await requireLotPage(id, slug);
  return children;
}
