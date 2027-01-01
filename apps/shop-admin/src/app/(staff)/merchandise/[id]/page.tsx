import { AdminFailedPage } from "@/components/admin-fetch-state";
import { MerchandiseProductEditor } from "@/components/merchandise/merchandise-product-editor.client";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { fetchAdminJson } from "@/server/application/load-admin-data";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import type { MerchandiseProductDetail } from "@auction/shop-contracts";
import { notFound, redirect } from "next/navigation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata = { title: "Edit product" };

export default async function ShopAdminMerchandiseProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [result, trail] = await Promise.all([
    fetchAdminJson<MerchandiseProductDetail>(`merchandise/products/${id}`),
    loadRecordTrail("product", id, searchParams),
  ]);
  if (result.status === "unauthorized") redirect("/login");
  if (result.status === "not_found") notFound();
  if (result.status !== "ok") return <AdminFailedPage title="Product" status={result.status} />;
  return (
    <RecordTrailProvider trail={trail}>
      <MerchandiseProductEditor key={result.data.productId} detail={result.data} />
    </RecordTrailProvider>
  );
}
