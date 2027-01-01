import { AdminFailedPage } from "@/components/admin-fetch-state";
import { RecordLoading } from "@/components/loading/record-loading";
import { ProductionTaskPage } from "@/components/production/production-task-page.client";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { fetchAdminJson, loadAdminSession } from "@/server/application/load-admin-data";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import type {
  AdminProductionAssigneesResponse,
  AdminProductionTaskDetail,
} from "@auction/shop-contracts";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

export const metadata = { title: "Production task" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ProductionTaskRoute(props: Parameters<typeof ProductionTaskRouteBody>[0]) {
  return (
    <Suspense fallback={<RecordLoading withSummary withMeta withActions />}>
      <ProductionTaskRouteBody {...props} />
    </Suspense>
  );
}

async function ProductionTaskRouteBody({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const [task, assignees, session, trail] = await Promise.all([
    fetchAdminJson<AdminProductionTaskDetail>(`production/tasks/${id}`),
    fetchAdminJson<AdminProductionAssigneesResponse>("production/assignees"),
    loadAdminSession(),
    loadRecordTrail("task", id, searchParams),
  ]);
  if (
    task.status === "unauthorized" ||
    assignees.status === "unauthorized" ||
    session.status === "unauthorized"
  ) {
    redirect("/login");
  }
  if (task.status === "not_found") notFound();
  if (task.status !== "ok") return <AdminFailedPage title="Production task" status={task.status} />;
  if (assignees.status !== "ok" || session.status !== "ok") {
    return <AdminFailedPage title="Production task" status="failed" />;
  }

  return (
    <RecordTrailProvider trail={trail}>
      <ProductionTaskPage
        task={task.data}
        assignees={assignees.data.items}
        currentSubject={session.data.subject}
      />
    </RecordTrailProvider>
  );
}
