import { AdminFailedPage } from "@/components/admin-fetch-state";
import { EnquiriesList } from "@/components/enquiries/enquiries-list.client";
import { ListLoading } from "@/components/loading/list-loading";
import { adminListPath } from "@/server/application/admin-list-path";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import {
  enquiriesList,
  enquiryPath,
  parseEnquiriesState,
  parseEnquiryRef,
} from "@/server/domain/enquiry-inbox.vm";
import type {
  AdminEnquiryAssigneesResponse,
  AdminEnquiryListResponse,
} from "@auction/shop-contracts";
import { redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Enquiries" };

const EMPTY: AdminEnquiryListResponse = {
  items: [],
  nextCursor: null,
  counts: { new: 0, in_progress: 0, closed: 0 },
};

export default function EnquiriesPage(props: Parameters<typeof EnquiriesBody>[0]) {
  return (
    <Suspense fallback={<ListLoading screen="enquiries" />}>
      <EnquiriesBody {...props} />
    </Suspense>
  );
}

async function EnquiriesBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const state = parseEnquiriesState(await searchParams);
  // A link to the enquiry panel that used to be here (`?enquiry=kind:id`) opens the conversation.
  const linked = parseEnquiryRef(state.open);
  if (linked) {
    redirect(
      enquiriesList.recordHref(
        state,
        enquiryPath({ kind: linked.kind, id: encodeURIComponent(linked.id) }),
      ),
    );
  }
  const [result, session, assignees] = await Promise.all([
    fetchAdminJson<AdminEnquiryListResponse>(
      adminListPath("enquiries", {
        cursor: state.cursor,
        query: enquiriesList.apiQuery(state),
      }),
    ),
    loadAdminSession(),
    fetchAdminJson<AdminEnquiryAssigneesResponse>("enquiries/assignees"),
  ]);
  if (result.status === "unauthorized" || session.status === "unauthorized") redirect("/login");
  if (result.status === "forbidden" || result.status === "not_found") {
    return <AdminFailedPage title="Enquiries" status={result.status} />;
  }
  if (session.status !== "ok") return <AdminFailedPage title="Enquiries" status="failed" />;

  return (
    <EnquiriesList
      state={state}
      page={result.status === "ok" ? result.data : EMPTY}
      loadFailed={result.status === "failed"}
      currentSubject={session.data.subject}
      assignees={assignees.status === "ok" ? assignees.data.items : []}
      canWrite={session.data.capabilities.includes("enquiry.write")}
    />
  );
}
