import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ListBoundary, type SearchParams } from "@/components/loading/list-boundary";
import { OrderList } from "@/components/orders/order-list.client";
import { adminListPath } from "@/server/application/admin-list-path";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import { orderListApiQuery, parseOrderListQuery } from "@/server/domain/order-list.vm";
import type { AdminOrderList, AdminOrderSummary } from "@auction/shop-contracts";
import { redirect } from "next/navigation";

export const metadata = { title: "Orders" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <ListBoundary screen="orders" searchParams={params}>
      <OrdersPageBody params={params} />
    </ListBoundary>
  );
}

async function OrdersPageBody({ params }: { params: SearchParams }) {
  const query = parseOrderListQuery(params);
  const [result, summary, session] = await Promise.all([
    fetchAdminJson<AdminOrderList>(
      adminListPath("orders", { cursor: query.cursor, query: orderListApiQuery(query) }),
    ),
    fetchAdminJson<AdminOrderSummary>("orders/summary"),
    loadAdminSession(),
  ]);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status !== "ok") {
    return <AdminFailedPage title="Orders" status={result.status} />;
  }

  return (
    <OrderList
      query={query}
      page={result.data}
      // The list stands on its own; without the summary the page simply has no numbers row.
      summary={summary.status === "ok" ? summary.data : null}
      now={new Date().toISOString()}
      canChangeGallerySales={
        session.status === "ok" && session.data.capabilities.includes("order.write")
      }
    />
  );
}
