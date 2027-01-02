import { AdminFailedPage } from "@/components/admin-fetch-state";
import { EnquiryConversation } from "@/components/enquiries/enquiry-conversation.client";
import { RecordLoading } from "@/components/loading/record-loading";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import { getShopAdminContainer } from "@/server/container";
import { enquiryContextLinks } from "@/server/domain/enquiry-detail.vm";
import {
  type AdminEnquiryAssigneesResponse,
  type AdminEnquiryDetail,
  ENQUIRY_KINDS,
} from "@auction/shop-contracts";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Enquiry" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EnquiryDetailPage(props: Parameters<typeof EnquiryDetailBody>[0]) {
  return (
    <Suspense fallback={<RecordLoading withMeta withActions />}>
      <EnquiryDetailBody {...props} />
    </Suspense>
  );
}

async function EnquiryDetailBody({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kind, id } = await params;
  if (!ENQUIRY_KINDS.some((known) => known === kind) || !UUID_PATTERN.test(id)) notFound();

  const [detailResult, sessionResult, trail] = await Promise.all([
    fetchAdminJson<AdminEnquiryDetail>(`enquiries/${kind}/${id}`),
    loadAdminSession(),
    loadRecordTrail("enquiry", `${kind}/${id}`, searchParams),
  ]);
  if (detailResult.status === "unauthorized" || sessionResult.status === "unauthorized") {
    redirect("/login");
  }
  if (detailResult.status === "not_found") notFound();
  if (detailResult.status !== "ok" || sessionResult.status !== "ok") {
    return <AdminFailedPage title="Enquiry" status="failed" />;
  }

  const session = sessionResult.data;
  const canWrite = session.capabilities.includes("enquiry.write");
  const assignees = canWrite
    ? await fetchAdminJson<AdminEnquiryAssigneesResponse>("enquiries/assignees")
    : null;
  if (canWrite && assignees?.status !== "ok") {
    return <AdminFailedPage title="Enquiry" status="failed" />;
  }

  return (
    <RecordTrailProvider trail={trail}>
      <EnquiryConversation
        detail={detailResult.data}
        assignees={assignees?.status === "ok" ? assignees.data.items : []}
        currentSubject={session.subject}
        canWrite={canWrite}
        contextLinks={enquiryContextLinks(
          detailResult.data,
          getShopAdminContainer().config.artPublicUrl ?? null,
        )}
      />
    </RecordTrailProvider>
  );
}
