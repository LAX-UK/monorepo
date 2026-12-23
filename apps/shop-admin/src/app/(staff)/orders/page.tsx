import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ListLoading } from "@/components/loading/list-loading";
import { OrderList } from "@/components/orders/order-list.client";
import { adminListPath } from "@/server/application/admin-list-path";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import { orderListApiQuery, parseOrderListQuery } from "@/server/domain/order-list.vm";
import type { AdminOrderList, AdminOrderSummary } from "@auction/shop-contracts";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Orders" };

export default function OrdersPage(props: Parameters<typeof OrdersBody>[0]) {
  return (
    <Suspense fallback={<ListLoading screen="orders" />}>
      <OrdersBody {...props} />
    </Suspense>
  );
}

async function OrdersBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseOrderListQuery(await searchParams);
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
