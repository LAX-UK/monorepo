import { requireLotPage } from "@/lib/marketing/lot-page-existence";
import { searchParamsFromHeader } from "@/lib/marketing/request-search-params";
import { headers } from "next/headers";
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
  const search = (await headers()).get("x-search");
  await requireLotPage(id, slug, searchParamsFromHeader(search));
  return children;
}
