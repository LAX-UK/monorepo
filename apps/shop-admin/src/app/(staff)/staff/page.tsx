import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ListBoundary, type SearchParams } from "@/components/loading/list-boundary";
import { StaffList } from "@/components/staff/staff-list.client";
import { adminListPath } from "@/server/application/admin-list-path";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import { getShopAdminContainer } from "@/server/container";
import { staffList } from "@/server/domain/people-lists.vm";
import type { AdminStaffMemberList } from "@auction/shop-contracts";
import { redirect } from "next/navigation";

export const metadata = { title: "Staff" };

const EMPTY: AdminStaffMemberList = { items: [], nextCursor: null };

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <ListBoundary screen="staff" searchParams={params}>
      <StaffPageBody params={params} />
    </ListBoundary>
  );
}

async function StaffPageBody({ params }: { params: SearchParams }) {
  const state = staffList.parse(params);
  // The staff panel is gone (roles are in the row, managed in Bid admin): an old link to it
  // (`?staff=`) shows the list as it was.
  if (state.open) redirect(staffList.href(state));
  const [result, session] = await Promise.all([
    fetchAdminJson<AdminStaffMemberList>(
      adminListPath("staff", { cursor: state.cursor, query: staffList.apiQuery(state) }),
    ),
    loadAdminSession(),
  ]);
  if (result.status === "unauthorized" || session.status === "unauthorized") redirect("/login");
  if (result.status === "forbidden" || result.status === "not_found") {
    return <AdminFailedPage title="Staff" status={result.status} />;
  }

  const { bidPublicUrl } = getShopAdminContainer().config;
  return (
    <StaffList
      state={state}
      page={result.status === "ok" ? result.data : EMPTY}
      loadFailed={result.status === "failed"}
      currentSubject={session.status === "ok" ? session.data.subject : ""}
      bidStaffUrl={bidPublicUrl ? `${bidPublicUrl}/admin/staff` : undefined}
    />
  );
}
