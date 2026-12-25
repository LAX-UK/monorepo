import { AdminFailedPage } from "@/components/admin-fetch-state";
import { ListBoundary, type SearchParams } from "@/components/loading/list-boundary";
import { FramingDueList } from "@/components/production/framing-due-list.client";
import { ProductionQueue } from "@/components/production/production-queue.client";
import { adminListPath } from "@/server/application/admin-list-path";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import { productionList } from "@/server/domain/sales-lists.vm";
import type {
  AdminFramingDueList,
  AdminProductionAssigneesResponse,
  AdminProductionTaskList,
} from "@auction/shop-contracts";
import { redirect } from "next/navigation";

export const metadata = { title: "Production" };

const EMPTY: Omit<AdminProductionTaskList, "counts"> = { items: [], nextCursor: null };

export default async function ShopAdminProductionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <ListBoundary screen="production" searchParams={params}>
      <ShopAdminProductionPageBody params={params} />
    </ListBoundary>
  );
}

async function ShopAdminProductionPageBody({ params }: { params: SearchParams }) {
  const state = productionList.parse(params);
  const [tasks, assignees, session, framing] = await Promise.all([
    fetchAdminJson<AdminProductionTaskList>(
      adminListPath("production/tasks", {
        cursor: state.cursor,
        query: productionList.apiQuery(state),
      }),
    ),
    fetchAdminJson<AdminProductionAssigneesResponse>("production/assignees"),
    loadAdminSession(),
    fetchAdminJson<AdminFramingDueList>("framing-tasks"),
  ]);
  if (
    tasks.status === "unauthorized" ||
    assignees.status === "unauthorized" ||
    session.status === "unauthorized"
  ) {
    redirect("/login");
  }
  if (tasks.status === "forbidden" || tasks.status === "not_found") {
    return <AdminFailedPage title="Production" status={tasks.status} />;
  }
  if (session.status !== "ok") return <AdminFailedPage title="Production" status="failed" />;

  return (
    <ProductionQueue
      state={state}
      page={tasks.status === "ok" ? tasks.data : EMPTY}
      loadFailed={tasks.status === "failed" || assignees.status !== "ok"}
      assignees={assignees.status === "ok" ? assignees.data.items : []}
      currentSubject={session.data.subject}
      framing={
        framing.status === "ok" ? (
          <FramingDueList items={framing.data.items} />
        ) : framing.status === "failed" ? (
          <FramingDueList items={[]} failed />
        ) : null
      }
    />
  );
}
