import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ListBoundary, type SearchParams } from "@/components/loading/list-boundary";
import { FulfilmentList } from "@/components/orders/fulfilment-list.client";
import { adminListPath } from "@/server/application/admin-list-path";
import { fetchAdminJson } from "@/server/application/load-admin-data";
import { fulfilmentList } from "@/server/domain/sales-lists.vm";
import type { AdminFulfilmentList } from "@auction/shop-contracts";
import { redirect } from "next/navigation";

export const metadata = { title: "Fulfilment" };

const EMPTY: AdminFulfilmentList = { items: [], nextCursor: null };

export default async function ShopAdminFulfilmentPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <ListBoundary screen="fulfilment" searchParams={params}>
      <ShopAdminFulfilmentPageBody params={params} />
    </ListBoundary>
  );
}

async function ShopAdminFulfilmentPageBody({ params }: { params: SearchParams }) {
  const state = fulfilmentList.parse(params);
  const result = await fetchAdminJson<AdminFulfilmentList>(
    adminListPath("fulfilment", { cursor: state.cursor, query: fulfilmentList.apiQuery(state) }),
  );
  if (result.status === "unauthorized") redirect("/login");
  if (result.status === "forbidden" || result.status === "not_found") {
    return <AdminFailedPage title="Fulfilment" status={result.status} />;
  }

  return (
    <FulfilmentList
      state={state}
      page={result.status === "ok" ? result.data : EMPTY}
      loadFailed={result.status === "failed"}
    />
  );
}
